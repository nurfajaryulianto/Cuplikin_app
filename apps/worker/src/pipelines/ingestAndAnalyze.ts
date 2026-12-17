import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Storage } from "@google-cloud/storage";
import type { Redis } from "ioredis";
import type { Pool } from "pg";
import type pino from "pino";
import {
  AnalyzeProjectSchema,
  buildSentenceSegments,
  computeChunkRanges,
  deduplicateOverlappingMoments,
  LIMITS,
  snapMomentToSentenceBoundaries,
  type GeminiMoment,
  type TranscriptWord
} from "@cuplikin/shared";
import type { WorkerEnv } from "../config/env.js";
import {
  selectMomentsFromYouTubeUrlWithGemini,
  selectMomentsWithGemini
} from "../ai/geminiClient.js";
import {
  mergeChunkTranscriptWords,
  transcribeAudioChunkWithGoogleStt
} from "../ai/sttClient.js";
import {
  buildExtractAudioArgs,
  buildProxy360pArgs,
  probeVideoDurationSec,
  runBinary
} from "../ffmpeg/commands.js";
import { decryptStoredApiKey } from "../services/crypto.js";
import {
  getEncryptedUserGeminiKey,
  getProjectForWorker,
  getTranscript,
  saveMoments,
  saveTranscript,
  updateJobRow,
  updateProjectForWorker
} from "../services/db.js";
import { publishJobEvent } from "../services/events.js";
import { sendPushNotificationToUser } from "../services/notifications.js";
import {
  downloadGcsFile,
  downloadGoogleDriveToFile,
  uploadFileToGcs
} from "../services/gcs.js";

export interface AiJobPayload {
  jobId: string;
  projectId: string;
  userId: string;
  type: "ingest" | "transcribe" | "analyze_moments";
  data?: Record<string, unknown>;
}

async function resolveWorkerGeminiKey(
  pool: Pool,
  userId: string,
  env: WorkerEnv
): Promise<string> {
  const encrypted = await getEncryptedUserGeminiKey(pool, userId);
  if (encrypted) {
    return decryptStoredApiKey(encrypted, env.ENCRYPTION_KEY);
  }
  if (env.ALLOW_SERVER_GEMINI_FALLBACK && env.GEMINI_API_KEY) {
    return env.GEMINI_API_KEY;
  }
  throw new Error(
    "Gemini API Key belum tersedia untuk pengguna ini maupun fallback server."
  );
}

export async function runAiPipelineJob(ctx: {
  payload: AiJobPayload;
  pool: Pool;
  storage: Storage;
  redis: Redis | null;
  env: WorkerEnv;
  logger: pino.Logger;
}): Promise<void> {
  const { payload, pool, storage, redis, env, logger } = ctx;
  const project = await getProjectForWorker(pool, payload.projectId);
  if (!project) {
    throw new Error(`Proyek tidak ditemukan: ${payload.projectId}`);
  }

  const workDir = await mkdtemp(path.join(os.tmpdir(), "cuplikin-ai-"));

  try {
    const emit = async (
      status: "active" | "completed" | "failed",
      progress: number,
      stageLabel: string,
      errorMessage?: string
    ) => {
      await updateJobRow(pool, payload.jobId, {
        status,
        progress,
        errorMessage: errorMessage ?? null
      });
      await publishJobEvent(redis, {
        jobId: payload.jobId,
        projectId: project.id,
        type: payload.type,
        status,
        progress,
        stageLabel,
        errorMessage
      });
    };

    if (
      project.sourceType === "youtube_analysis" &&
      project.sourceUri &&
      !project.sourceUri.startsWith("gs://")
    ) {
      await updateProjectForWorker(pool, project.id, { status: "analyzing" });
      await emit("active", 35, "Menganalisis video YouTube via Gemini API resmi");

      const params = AnalyzeProjectSchema.parse(payload.data ?? {});
      const geminiApiKey = await resolveWorkerGeminiKey(
        pool,
        project.userId,
        env
      );

      const ytMoments = await selectMomentsFromYouTubeUrlWithGemini({
        apiKey: geminiApiKey,
        model: env.GEMINI_MODEL,
        youtubeUrl: project.sourceUri,
        language: project.language,
        minDurationSec: params.minDurationSec,
        maxDurationSec: params.maxDurationSec,
        targetCount: params.targetCount,
        niche: project.profileNiche,
        logger,
        jobId: payload.jobId
      });

      const finalMoments = deduplicateOverlappingMoments(
        ytMoments,
        LIMITS.MAX_OVERLAP_RATIO,
        params.targetCount
      );

      await saveMoments(pool, project.id, finalMoments);
      await updateProjectForWorker(pool, project.id, {
        status: "awaiting_selection"
      });
      await emit("completed", 100, "Kandidat momen YouTube siap dipilih");
      await sendPushNotificationToUser({
        pool,
        userId: project.userId,
        title: "Analisis YouTube Selesai!",
        body: `${finalMoments.length} momen dari "${project.title}" siap ditinjau.`,
        data: { projectId: project.id, type: "moments_ready" },
        accessToken: env.EXPO_ACCESS_TOKEN || undefined,
        logger
      });
      return;
    }

    await emit("active", 10, "Mengunduh & memvalidasi video");

    const sourceVideoPath = path.join(workDir, "source.mp4");
    const proxyVideoPath = path.join(workDir, "proxy360p.mp4");

    if (project.sourceType === "drive" && !project.sourceUri?.startsWith("gs://")) {
      const driveFileId = String(payload.data?.driveFileId ?? "");
      if (!driveFileId) {
        throw new Error("driveFileId tidak tersedia pada job Drive");
      }
      await downloadGoogleDriveToFile(
        driveFileId,
        env.GOOGLE_DRIVE_API_KEY,
        sourceVideoPath
      );
      const uploadedGcsUri = await uploadFileToGcs(
        storage,
        env.GCS_BUCKET_NAME,
        sourceVideoPath,
        `users/${project.userId}/projects/${project.id}/source.mp4`,
        "video/mp4"
      );
      await updateProjectForWorker(pool, project.id, {
        sourceUri: uploadedGcsUri
      });
    } else if (project.sourceUri?.startsWith("gs://")) {
      await downloadGcsFile(storage, project.sourceUri, sourceVideoPath);
    } else {
      throw new Error("Sumber video proyek tidak valid");
    }

    const durationSec = await probeVideoDurationSec(sourceVideoPath);
    if (durationSec > LIMITS.MAX_VIDEO_DURATION_SEC) {
      throw new Error("Durasi video melebihi batas maksimal 180 menit");
    }

    // Generate 360p proxy once per project for fast client preview & optional Gemini visual context
    let proxyUri = project.proxyUri;
    if (!proxyUri) {
      await runBinary("ffmpeg", buildProxy360pArgs(sourceVideoPath, proxyVideoPath));
      proxyUri = await uploadFileToGcs(
        storage,
        env.GCS_BUCKET_NAME,
        proxyVideoPath,
        `users/${project.userId}/projects/${project.id}/proxy360p.mp4`,
        "video/mp4"
      );
      await updateProjectForWorker(pool, project.id, {
        proxyUri,
        durationSec
      });
    } else {
      await downloadGcsFile(storage, proxyUri, proxyVideoPath);
    }

    // Transcribe if not yet cached
    let transcript = await getTranscript(pool, project.id);
    if (!transcript) {
      await updateProjectForWorker(pool, project.id, { status: "transcribing" });
      await emit("active", 35, "Mengekstrak audio & transkrip Speech-to-Text");

      const chunks = computeChunkRanges(
        durationSec,
        LIMITS.CHUNK_DURATION_SEC,
        LIMITS.CHUNK_OVERLAP_SEC
      );

      const chunkWordsList: TranscriptWord[][] = [];
      for (const chunk of chunks) {
        const wavPath = path.join(workDir, `chunk-${chunk.index}.wav`);
        await runBinary(
          "ffmpeg",
          buildExtractAudioArgs(
            sourceVideoPath,
            wavPath,
            chunk.startSec,
            chunk.endSec - chunk.startSec
          )
        );
        const words = await transcribeAudioChunkWithGoogleStt({
          audioFilePath: wavPath,
          projectId: env.GCS_PROJECT_ID,
          languageCode: project.language || env.GOOGLE_STT_LANGUAGE,
          chunkOffsetSec: chunk.startSec,
          chunkDurationSec: chunk.endSec - chunk.startSec,
          storage,
          bucketName: env.GCS_BUCKET_NAME,
          tempGcsObjectPath: `users/${project.userId}/projects/${project.id}/tmp-audio/chunk-${chunk.index}.wav`
        });
        chunkWordsList.push(words);
      }

      const mergedWords = mergeChunkTranscriptWords(chunkWordsList);
      const fullText = mergedWords.map((w) => w.word).join(" ");
      await saveTranscript(pool, project.id, mergedWords, fullText);
      transcript = { words: mergedWords, fullText };
    }

    const existingMomentsCheck = payload.data?.preserveMoments
      ? await pool.query("SELECT 1 FROM moments WHERE project_id = $1 LIMIT 1", [
          project.id
        ])
      : { rows: [] };

    if (existingMomentsCheck.rows.length > 0) {
      await updateProjectForWorker(pool, project.id, {
        status: "awaiting_selection"
      });
      await emit("completed", 100, "Video sumber siap untuk dirender");
      return;
    }

    // Analyze with Gemini
    await updateProjectForWorker(pool, project.id, { status: "analyzing" });
    await emit("active", 70, "Analisis AI memilih momen terbaik");

    const params = AnalyzeProjectSchema.parse(payload.data ?? {});
    const geminiApiKey = await resolveWorkerGeminiKey(
      pool,
      project.userId,
      env
    );

    const sentences = buildSentenceSegments(transcript.words);
    const analysisChunks = computeChunkRanges(
      durationSec,
      LIMITS.CHUNK_DURATION_SEC,
      LIMITS.CHUNK_OVERLAP_SEC
    );

    const chunkMomentsNested = await Promise.all(
      analysisChunks.map((chunk) => {
        const chunkSentences = sentences.filter(
          (s) => s.endSec >= chunk.startSec && s.startSec <= chunk.endSec
        );
        if (chunkSentences.length === 0) return Promise.resolve<GeminiMoment[]>([]);
        return selectMomentsWithGemini({
          apiKey: geminiApiKey,
          model: env.GEMINI_MODEL,
          sentences: chunkSentences,
          durationSec: chunk.endSec - chunk.startSec,
          language: project.language,
          minDurationSec: params.minDurationSec,
          maxDurationSec: params.maxDurationSec,
          targetCount: Math.max(
            3,
            Math.ceil(params.targetCount / analysisChunks.length)
          ),
          niche: project.profileNiche,
          proxyVideoPath:
            params.useVisualContext && durationSec < 3600
              ? proxyVideoPath
              : undefined,
          logger,
          jobId: payload.jobId
        });
      })
    );

    const rawMoments = chunkMomentsNested.flat();
    const snapped = rawMoments.map((m) =>
      snapMomentToSentenceBoundaries(
        m,
        sentences,
        params.minDurationSec,
        params.maxDurationSec
      )
    );
    const finalMoments = deduplicateOverlappingMoments(
      snapped,
      LIMITS.MAX_OVERLAP_RATIO,
      params.targetCount
    );

    await saveMoments(pool, project.id, finalMoments);
    await updateProjectForWorker(pool, project.id, {
      status: "awaiting_selection"
    });
    await emit("completed", 100, "Kandidat momen siap dipilih");
    await sendPushNotificationToUser({
      pool,
      userId: project.userId,
      title: "Kandidat Klip Siap!",
      body: `${finalMoments.length} momen terbaik untuk "${project.title}" siap dipilih.`,
      data: { projectId: project.id, type: "moments_ready" },
      accessToken: env.EXPO_ACCESS_TOKEN || undefined,
      logger
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Terjadi kesalahan saat analisis AI";
    await updateProjectForWorker(pool, project.id, { status: "failed" });
    await updateJobRow(pool, payload.jobId, {
      status: "failed",
      errorCode: "AI_PIPELINE_FAILED",
      errorMessage: message
    });
    await publishJobEvent(redis, {
      jobId: payload.jobId,
      projectId: project.id,
      type: payload.type,
      status: "failed",
      progress: 0,
      stageLabel: "Proses gagal",
      errorMessage: message
    });
    throw err;
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
