import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Storage } from "@google-cloud/storage";
import type { Redis } from "ioredis";
import type { Pool } from "pg";
import type pino from "pino";
import type { FramingMode, StyleConfig } from "@cuplikin/shared";
import type { WorkerEnv } from "../config/env.js";
import { generateClipAssSubtitle } from "../ffmpeg/assGenerator.js";
import { runBinary } from "../ffmpeg/commands.js";
import {
  buildRenderClipArgs,
  type FaceKeyframe,
  type PodcastSpeakerBox
} from "../ffmpeg/renderCommand.js";
import {
  getProjectForWorker,
  getTranscript,
  updateJobRow,
  updateProjectForWorker
} from "../services/db.js";
import { publishJobEvent } from "../services/events.js";
import { sendPushNotificationToUser } from "../services/notifications.js";
import { downloadGcsFile, uploadFileToGcs } from "../services/gcs.js";

export interface RenderClipJobPayload {
  jobId: string;
  projectId: string;
  userId: string;
  type: "render_clip" | "generate_proxy";
  data: {
    clipId: string;
    momentId: string;
    startSec: number;
    endSec: number;
    headline?: string;
    framing: FramingMode;
    style: StyleConfig;
    watermarkText?: string;
    sourceChannelText?: string;
    watermarkPosition?: "top" | "bottom";
  };
}

async function analyzeFacesForSegment(input: {
  faceServiceUrl: string;
  videoPath: string;
  startSec: number;
  endSec: number;
  mode: "face_follow" | "podcast_2_person";
  logger: pino.Logger;
}): Promise<{
  keyframes: FaceKeyframe[];
  speakers: PodcastSpeakerBox[];
}> {
  try {
    const res = await fetch(`${input.faceServiceUrl}/analyze-segment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        video_path: input.videoPath,
        start_sec: input.startSec,
        end_sec: input.endSec,
        mode: input.mode,
        sample_fps: 3.0
      })
    });
    if (!res.ok) {
      return { keyframes: [], speakers: [] };
    }
    const data = (await res.json()) as {
      detected: boolean;
      fallback_recommended: boolean;
      keyframes?: FaceKeyframe[];
      speakers?: PodcastSpeakerBox[];
    };
    if (!data.detected || data.fallback_recommended) {
      return { keyframes: [], speakers: [] };
    }
    return {
      keyframes: data.keyframes ?? [],
      speakers: data.speakers ?? []
    };
  } catch (err) {
    input.logger.warn(
      { err },
      "face-service tidak terjangkau, fallback ke bingkai blur"
    );
    return { keyframes: [], speakers: [] };
  }
}

export async function createRenderWorkDir(sharedMediaDir: string): Promise<string> {
  try {
    await mkdir(sharedMediaDir, { recursive: true });
    return await mkdtemp(path.join(sharedMediaDir, "render-"));
  } catch {
    return mkdtemp(path.join(os.tmpdir(), "cuplikin-render-"));
  }
}

export async function runRenderClipJob(ctx: {
  payload: RenderClipJobPayload;
  pool: Pool;
  storage: Storage;
  redis: Redis | null;
  env: WorkerEnv;
  logger: pino.Logger;
}): Promise<void> {
  const { payload, pool, storage, redis, env, logger } = ctx;
  const project = await getProjectForWorker(pool, payload.projectId);
  if (!project || !project.sourceUri) {
    throw new Error("Sumber video proyek tidak ditemukan");
  }

  const workDir = await createRenderWorkDir(env.SHARED_MEDIA_DIR);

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

    await pool.query(`UPDATE clips SET status = 'rendering' WHERE id = $1`, [
      payload.data.clipId
    ]);
    await emit("active", 15, "Menyiapkan video sumber untuk render");
    const sourcePath = path.join(workDir, "source.mp4");
    await downloadGcsFile(storage, project.sourceUri, sourcePath);

    let keyframes: FaceKeyframe[] = [];
    let speakers: PodcastSpeakerBox[] = [];

    if (
      payload.data.framing === "face_follow" ||
      payload.data.framing === "podcast_2_person"
    ) {
      await emit("active", 35, "Melacak posisi wajah pembicara");
      const faceResult = await analyzeFacesForSegment({
        faceServiceUrl: env.FACE_SERVICE_URL,
        videoPath: sourcePath,
        startSec: payload.data.startSec,
        endSec: payload.data.endSec,
        mode: payload.data.framing,
        logger
      });
      keyframes = faceResult.keyframes;
      speakers = faceResult.speakers;
    }

    await emit("active", 55, "Membuat subtitle ASS karaoke");
    const transcript = await getTranscript(pool, project.id);
    const assContent = generateClipAssSubtitle({
      startSec: payload.data.startSec,
      endSec: payload.data.endSec,
      words: transcript?.words ?? [],
      style: payload.data.style,
      headline: payload.data.headline,
      watermarkText: payload.data.watermarkText,
      sourceChannelText: payload.data.sourceChannelText,
      watermarkPosition: payload.data.watermarkPosition
    });

    const assPath = path.join(workDir, "subtitles.ass");
    const outputPath = path.join(workDir, "clip-1080x1920.mp4");
    await writeFile(assPath, assContent, "utf8");

    await emit("active", 70, "Merender klip 1080x1920 (FFmpeg)");
    const ffmpegArgs = buildRenderClipArgs({
      sourcePath,
      assPath,
      outputPath,
      startSec: payload.data.startSec,
      endSec: payload.data.endSec,
      framing: payload.data.framing,
      backgroundColor: payload.data.style.backgroundColor,
      faceKeyframes: keyframes,
      podcastSpeakers: speakers
    });
    await runBinary("ffmpeg", ffmpegArgs);

    await emit("active", 90, "Mengunggah klip hasil ke penyimpanan");
    const outputUri = await uploadFileToGcs(
      storage,
      env.GCS_BUCKET_NAME,
      outputPath,
      `users/${project.userId}/projects/${project.id}/clips/${payload.data.clipId}.mp4`,
      "video/mp4"
    );

    const clipDuration = Number(
      (payload.data.endSec - payload.data.startSec).toFixed(2)
    );
    await pool.query(
      `UPDATE clips SET status = 'completed', output_uri = $2, duration_sec = $3 WHERE id = $1`,
      [payload.data.clipId, outputUri, clipDuration]
    );

    const pendingRes = await pool.query<{ pending: number }>(
      `SELECT COUNT(*)::int AS pending
       FROM clips c
       JOIN moments m ON m.id = c.moment_id
       WHERE m.project_id = $1 AND c.status IN ('queued', 'rendering')`,
      [project.id]
    );
    if ((pendingRes.rows[0]?.pending ?? 0) === 0) {
      await updateProjectForWorker(pool, project.id, { status: "completed" });
    }
    await emit("completed", 100, "Klip selesai dirender");
    await sendPushNotificationToUser({
      pool,
      userId: project.userId,
      title: "Klip Selesai Dirender!",
      body: `Klip "${payload.data.headline ?? project.title}" siap diunduh dan dibagikan.`,
      data: {
        projectId: project.id,
        clipId: payload.data.clipId,
        type: "clip_ready"
      },
      accessToken: env.EXPO_ACCESS_TOKEN || undefined,
      logger
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Render video FFmpeg gagal";
    await pool.query(`UPDATE clips SET status = 'failed' WHERE id = $1`, [
      payload.data.clipId
    ]);
    await updateJobRow(pool, payload.jobId, {
      status: "failed",
      errorCode: "RENDER_FAILED",
      errorMessage: message
    });
    await publishJobEvent(redis, {
      jobId: payload.jobId,
      projectId: project.id,
      type: payload.type,
      status: "failed",
      progress: 0,
      stageLabel: "Render gagal",
      errorMessage: message
    });
    throw err;
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
