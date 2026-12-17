import type { FastifyInstance } from "fastify";
import {
  AnalyzeProjectSchema,
  CreateManualMomentSchema,
  LIMITS,
  UpdateMomentSchema
} from "@cuplikin/shared";
import type { ApiEnv } from "../config/env.js";
import { createAuthGuard } from "../plugins/auth.js";
import type { AppRepositories } from "../repositories/interfaces.js";
import {
  extractTranscriptExcerpt,
  type GeminiCopyService
} from "../services/geminiCopy.js";
import type { QueueService } from "../services/queue.js";

export interface MomentRoutesDeps {
  env: ApiEnv;
  repos: AppRepositories;
  queue: QueueService;
  geminiCopy: GeminiCopyService;
}

export async function registerMomentRoutes(
  app: FastifyInstance,
  deps: MomentRoutesDeps
): Promise<void> {
  const { env, repos, queue, geminiCopy } = deps;
  const authGuard = createAuthGuard(env, repos.users);

  app.post<{ Params: { id: string } }>(
    "/projects/:id/analyze",
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = AnalyzeProjectSchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Parameter analisis Auto Klip tidak valid."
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

      const activeCount = await repos.jobs.countActiveByUser(userId);
      if (activeCount >= LIMITS.MAX_ACTIVE_JOBS_PER_USER) {
        return reply.code(429).send({
          error: "TOO_MANY_ACTIVE_JOBS",
          message: "Maksimal 2 job aktif bersamaan."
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
            "Tambahkan Gemini API Key di Pengaturan sebelum menjalankan Auto Klip AI."
        });
      }

      await repos.projects.updateStatusAndSource(project.id, {
        status: "analyzing"
      });

      const job = await repos.jobs.create({
        projectId: project.id,
        type: "analyze_moments",
        status: "queued",
        progress: 0,
        payload: parsed.data
      });

      await queue.enqueueAiPipeline({
        jobId: job.id,
        projectId: project.id,
        userId,
        type: "analyze_moments",
        data: parsed.data
      });

      return reply.code(202).send({ job });
    }
  );

  app.get<{ Params: { id: string } }>(
    "/projects/:id/moments",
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
      const moments = await repos.moments.listByProject(project.id);
      return { moments };
    }
  );

  app.post<{ Params: { id: string } }>(
    "/projects/:id/moments",
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = CreateManualMomentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Data momen manual tidak valid."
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

      let headline = parsed.data.headline ?? "Klip Pilihan";
      let caption = "";
      let hashtags: string[] = [];

      if (parsed.data.autoHeadline) {
        const transcript = await repos.transcripts.findByProjectId(project.id);
        const excerpt = transcript
          ? extractTranscriptExcerpt(
              transcript.words,
              parsed.data.startSec,
              parsed.data.endSec
            )
          : project.title;
        const generated = await geminiCopy.regenerateMomentCopy({
          userId,
          transcriptExcerpt: excerpt
        });
        headline = generated.headline;
        caption = generated.caption;
        hashtags = generated.hashtags;
      }

      const moment = await repos.moments.createManual({
        projectId: project.id,
        startSec: parsed.data.startSec,
        endSec: parsed.data.endSec,
        headline,
        caption,
        hashtags
      });

      return reply.code(201).send({ moment });
    }
  );

  app.patch<{ Params: { id: string } }>(
    "/moments/:id",
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = UpdateMomentSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Pembaruan momen tidak valid."
        });
      }

      const existing = await repos.moments.findByIdForUser(
        request.params.id,
        request.authUser!.id
      );
      if (!existing) {
        return reply.code(404).send({
          error: "MOMENT_NOT_FOUND",
          message: "Momen tidak ditemukan."
        });
      }

      const nextStart = parsed.data.startSec ?? existing.startSec;
      const nextEnd = parsed.data.endSec ?? existing.endSec;
      if (nextEnd <= nextStart) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Waktu selesai harus lebih besar dari waktu mulai."
        });
      }

      const updated = await repos.moments.update(existing.id, parsed.data);
      return { moment: updated };
    }
  );

  app.post<{ Params: { id: string } }>(
    "/moments/:id/regenerate",
    { preHandler: authGuard },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const existing = await repos.moments.findByIdForUser(
        request.params.id,
        userId
      );
      if (!existing) {
        return reply.code(404).send({
          error: "MOMENT_NOT_FOUND",
          message: "Momen tidak ditemukan."
        });
      }

      const project = await repos.projects.findByIdForUser(
        existing.projectId,
        userId
      );
      const profile = project?.profileId
        ? await repos.profiles.findByIdForUser(project.profileId, userId)
        : null;

      const transcript = await repos.transcripts.findByProjectId(
        existing.projectId
      );
      const excerpt = transcript
        ? extractTranscriptExcerpt(
            transcript.words,
            existing.startSec,
            existing.endSec
          )
        : existing.headline;

      try {
        const copy = await geminiCopy.regenerateMomentCopy({
          userId,
          transcriptExcerpt: excerpt,
          niche: profile?.niche,
          currentHeadline: existing.headline
        });

        const updated = await repos.moments.update(existing.id, {
          headline: copy.headline,
          caption: copy.caption,
          hashtags: copy.hashtags
        });

        return { moment: updated };
      } catch (err) {
        return reply.code(400).send({
          error: "GEMINI_REGENERATE_FAILED",
          message:
            err instanceof Error
              ? err.message
              : "Gagal membuat ulang headline dan caption."
        });
      }
    }
  );
}
