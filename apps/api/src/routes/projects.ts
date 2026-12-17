import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import {
  AttachProjectSourceSchema,
  CONSENT_TEXT_VERSION,
  DriveProjectCreateSchema,
  LIMITS,
  normalizeYouTubeWatchUrl,
  UploadCompleteSchema,
  UploadInitSchema,
  YouTubeAnalyzeCreateSchema
} from "@cuplikin/shared";
import type { ApiEnv } from "../config/env.js";
import { createAuthGuard } from "../plugins/auth.js";
import type { AppRepositories } from "../repositories/interfaces.js";
import type { DriveService } from "../services/drive.js";
import type { QueueService } from "../services/queue.js";
import type { StorageService } from "../services/storage.js";

export interface ProjectRoutesDeps {
  env: ApiEnv;
  repos: AppRepositories;
  storage: StorageService;
  drive: DriveService;
  queue: QueueService;
}

export async function registerProjectRoutes(
  app: FastifyInstance,
  deps: ProjectRoutesDeps
): Promise<void> {
  const { env, repos, storage, drive, queue } = deps;
  const authGuard = createAuthGuard(env, repos.users);

  app.post("/uploads/init", { preHandler: authGuard }, async (request, reply) => {
    const parsed = UploadInitSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message:
          "Input video tidak valid. Pastikan format didukung, durasi maks 180 menit, ukuran maks 4 GB, dan izin dicentang.",
        issues: parsed.error.issues
      });
    }

    const userId = request.authUser!.id;
    const expiresAt = new Date(
      Date.now() + env.CLIP_RETENTION_HOURS * 3_600_000
    );

    const project = await repos.projects.create({
      userId,
      profileId: parsed.data.profileId ?? null,
      title: parsed.data.title,
      sourceType: "upload",
      sourceUri: null,
      durationSec: parsed.data.durationSec,
      language: parsed.data.language,
      status: "uploading",
      expiresAt
    });

    await repos.consents.record({
      userId,
      projectId: project.id,
      textVersion: CONSENT_TEXT_VERSION
    });

    const ext =
      parsed.data.mimeType === "video/quicktime"
        ? "mov"
        : parsed.data.mimeType === "video/x-matroska"
          ? "mkv"
          : parsed.data.mimeType === "video/webm"
            ? "webm"
            : "mp4";

    const objectPath = `users/${userId}/projects/${project.id}/source-${crypto.randomUUID()}.${ext}`;
    const { uploadUrl, gcsUri } = await storage.createResumableUploadUrl({
      objectPath,
      contentType: parsed.data.mimeType,
      origin: request.headers.origin
    });

    await repos.projects.updateStatusAndSource(project.id, {
      sourceUri: gcsUri
    });

    return reply.code(201).send({
      projectId: project.id,
      uploadUrl,
      sourceUri: gcsUri,
      expiresAt: expiresAt.toISOString()
    });
  });

  app.post(
    "/uploads/complete",
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = UploadCompleteSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Data konfirmasi upload tidak valid."
        });
      }

      const userId = request.authUser!.id;
      const project = await repos.projects.findByIdForUser(
        parsed.data.projectId,
        userId
      );
      if (!project || !project.sourceUri) {
        return reply.code(404).send({
          error: "PROJECT_NOT_FOUND",
          message: "Proyek atau file upload tidak ditemukan."
        });
      }

      const activeCount = await repos.jobs.countActiveByUser(userId);
      if (activeCount >= LIMITS.MAX_ACTIVE_JOBS_PER_USER) {
        return reply.code(429).send({
          error: "TOO_MANY_ACTIVE_JOBS",
          message: "Maksimal 2 proses aktif bersamaan. Tunggu salah satu selesai."
        });
      }

      const meta = await storage.getObjectMetadata(project.sourceUri);
      if (!meta.exists || meta.sizeBytes <= 0) {
        return reply.code(400).send({
          error: "UPLOAD_INCOMPLETE",
          message: "File video belum selesai diunggah ke storage."
        });
      }
      if (meta.sizeBytes > LIMITS.MAX_VIDEO_SIZE_BYTES) {
        return reply.code(413).send({
          error: "FILE_TOO_LARGE",
          message: "Ukuran file melebihi batas maksimal 4 GB."
        });
      }

      const updated = await repos.projects.updateStatusAndSource(project.id, {
        status: "transcribing",
        durationSec: parsed.data.durationSec ?? project.durationSec
      });

      const jobPayload = { preserveMoments: true };
      const job = await repos.jobs.create({
        projectId: project.id,
        type: "ingest",
        status: "queued",
        progress: 5,
        payload: jobPayload
      });

      await queue.enqueueAiPipeline({
        jobId: job.id,
        projectId: project.id,
        userId,
        type: "ingest",
        data: jobPayload
      });

      return reply.send({
        project: updated,
        job
      });
    }
  );

  app.post("/projects", { preHandler: authGuard }, async (request, reply) => {
    const parsed = DriveProjectCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Tautan Google Drive tidak valid atau izin belum dicentang.",
        issues: parsed.error.issues
      });
    }

    const userId = request.authUser!.id;
    const activeCount = await repos.jobs.countActiveByUser(userId);
    if (activeCount >= LIMITS.MAX_ACTIVE_JOBS_PER_USER) {
      return reply.code(429).send({
        error: "TOO_MANY_ACTIVE_JOBS",
        message: "Maksimal 2 proses aktif bersamaan."
      });
    }

    let driveMeta;
    try {
      driveMeta = await drive.validatePublicVideo(parsed.data.driveUrl);
    } catch (err) {
      return reply.code(400).send({
        error: "DRIVE_ACCESS_ERROR",
        message:
          err instanceof Error
            ? err.message
            : "Tautan Google Drive gagal divalidasi."
      });
    }

    const expiresAt = new Date(
      Date.now() + env.CLIP_RETENTION_HOURS * 3_600_000
    );

    const project = await repos.projects.create({
      userId,
      profileId: parsed.data.profileId ?? null,
      title: parsed.data.title,
      sourceType: "drive",
      sourceUri: parsed.data.driveUrl,
      language: parsed.data.language,
      status: "uploading",
      expiresAt
    });

    await repos.consents.record({
      userId,
      projectId: project.id,
      textVersion: CONSENT_TEXT_VERSION
    });

    const driveJobPayload = {
      driveFileId: driveMeta.fileId,
      mimeType: driveMeta.mimeType
    };
    const job = await repos.jobs.create({
      projectId: project.id,
      type: "ingest",
      status: "queued",
      progress: 0,
      payload: driveJobPayload
    });

    await queue.enqueueAiPipeline({
      jobId: job.id,
      projectId: project.id,
      userId,
      type: "ingest",
      data: driveJobPayload
    });

    return reply.code(201).send({
      project,
      job,
      driveFile: driveMeta
    });
  });

  app.post(
    "/projects/youtube-analyze",
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = YouTubeAnalyzeCreateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message:
            "Tautan YouTube atau parameter analisis tidak valid. Pastikan izin dicentang.",
          issues: parsed.error.issues
        });
      }

      const userId = request.authUser!.id;
      const activeCount = await repos.jobs.countActiveByUser(userId);
      if (activeCount >= LIMITS.MAX_ACTIVE_JOBS_PER_USER) {
        return reply.code(429).send({
          error: "TOO_MANY_ACTIVE_JOBS",
          message: "Maksimal 2 proses aktif bersamaan."
        });
      }

      const userCred = await repos.aiCredentials.getByUser(userId, "gemini");
      if (
        !userCred &&
        !(env.ALLOW_SERVER_GEMINI_FALLBACK && env.GEMINI_API_KEY)
      ) {
        return reply.code(400).send({
          error: "GEMINI_KEY_REQUIRED",
          message:
            "Tambahkan Gemini API Key di Pengaturan sebelum menganalisis link YouTube."
        });
      }

      let normalizedUrl: string;
      try {
        normalizedUrl = normalizeYouTubeWatchUrl(parsed.data.youtubeUrl);
      } catch (err) {
        return reply.code(400).send({
          error: "INVALID_YOUTUBE_URL",
          message:
            err instanceof Error ? err.message : "Tautan YouTube tidak valid."
        });
      }

      const expiresAt = new Date(
        Date.now() + env.CLIP_RETENTION_HOURS * 3_600_000
      );

      const project = await repos.projects.create({
        userId,
        profileId: parsed.data.profileId ?? null,
        title: parsed.data.title,
        sourceType: "youtube_analysis",
        sourceUri: normalizedUrl,
        language: parsed.data.language,
        status: "analyzing",
        expiresAt
      });

      await repos.consents.record({
        userId,
        projectId: project.id,
        textVersion: CONSENT_TEXT_VERSION
      });

      const ytJobPayload = {
        minDurationSec: parsed.data.minDurationSec,
        maxDurationSec: parsed.data.maxDurationSec,
        targetCount: parsed.data.targetCount
      };
      const job = await repos.jobs.create({
        projectId: project.id,
        type: "analyze_moments",
        status: "queued",
        progress: 5,
        payload: ytJobPayload
      });

      await queue.enqueueAiPipeline({
        jobId: job.id,
        projectId: project.id,
        userId,
        type: "analyze_moments",
        data: ytJobPayload
      });

      return reply.code(201).send({
        project,
        job
      });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/projects/:id/attach-source",
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = AttachProjectSourceSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Sumber video lampiran tidak valid.",
          issues: parsed.error.issues
        });
      }

      const userId = request.authUser!.id;
      const project = await repos.projects.findByIdForUser(
        request.params.id,
        userId
      );
      if (!project) {
        return reply.code(404).send({
          error: "PROJECT_NOT_FOUND",
          message: "Proyek tidak ditemukan."
        });
      }

      if (parsed.data.sourceType === "upload") {
        const ext =
          parsed.data.mimeType === "video/quicktime"
            ? "mov"
            : parsed.data.mimeType === "video/x-matroska"
              ? "mkv"
              : parsed.data.mimeType === "video/webm"
                ? "webm"
                : "mp4";

        const objectPath = `users/${userId}/projects/${project.id}/source-${crypto.randomUUID()}.${ext}`;
        const { uploadUrl, gcsUri } = await storage.createResumableUploadUrl({
          objectPath,
          contentType: parsed.data.mimeType,
          origin: request.headers.origin
        });

        await repos.projects.updateStatusAndSource(project.id, {
          sourceType: "upload",
          sourceUri: gcsUri,
          durationSec: parsed.data.durationSec
        });

        return reply.send({
          projectId: project.id,
          uploadUrl,
          sourceUri: gcsUri
        });
      }

      const activeCount = await repos.jobs.countActiveByUser(userId);
      if (activeCount >= LIMITS.MAX_ACTIVE_JOBS_PER_USER) {
        return reply.code(429).send({
          error: "TOO_MANY_ACTIVE_JOBS",
          message: "Maksimal 2 proses aktif bersamaan."
        });
      }

      let driveMeta;
      try {
        driveMeta = await drive.validatePublicVideo(parsed.data.driveUrl);
      } catch (err) {
        return reply.code(400).send({
          error: "DRIVE_ACCESS_ERROR",
          message:
            err instanceof Error
              ? err.message
              : "Tautan Google Drive gagal divalidasi."
        });
      }

      const updated = await repos.projects.updateStatusAndSource(project.id, {
        sourceType: "drive",
        sourceUri: parsed.data.driveUrl,
        status: "transcribing"
      });

      const attachPayload = {
        driveFileId: driveMeta.fileId,
        mimeType: driveMeta.mimeType,
        preserveMoments: true
      };
      const job = await repos.jobs.create({
        projectId: project.id,
        type: "ingest",
        status: "queued",
        progress: 0,
        payload: attachPayload
      });

      await queue.enqueueAiPipeline({
        jobId: job.id,
        projectId: project.id,
        userId,
        type: "ingest",
        data: attachPayload
      });

      return reply.send({
        project: updated,
        job
      });
    }
  );

  app.get("/projects", { preHandler: authGuard }, async (request) => {
    const items = await repos.projects.listByUser(request.authUser!.id);
    return { projects: items };
  });

  app.get<{ Params: { id: string } }>(
    "/projects/:id",
    { preHandler: authGuard },
    async (request, reply) => {
      const project = await repos.projects.findByIdForUser(
        request.params.id,
        request.authUser!.id
      );
      if (!project) {
        return reply.code(404).send({
          error: "PROJECT_NOT_FOUND",
          message: "Proyek tidak ditemukan."
        });
      }

      const [moments, clips, jobs, transcript, brief] = await Promise.all([
        repos.moments.listByProject(project.id),
        repos.clips.listByProject(project.id),
        repos.jobs.listByProject(project.id),
        repos.transcripts.findByProjectId(project.id),
        repos.briefs.findLatestByProject(project.id)
      ]);

      return {
        project,
        moments,
        clips,
        jobs,
        transcript,
        brief
      };
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/projects/:id",
    { preHandler: authGuard },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const project = await repos.projects.findByIdForUser(
        request.params.id,
        userId
      );
      if (!project) {
        return reply.code(404).send({
          error: "PROJECT_NOT_FOUND",
          message: "Proyek tidak ditemukan."
        });
      }

      await storage
        .deletePrefix(`users/${userId}/projects/${project.id}/`)
        .catch(() => undefined);
      await repos.projects.deleteForUser(project.id, userId);

      return reply.send({
        ok: true,
        message: "Proyek dan seluruh klip berhasil dihapus."
      });
    }
  );
}
