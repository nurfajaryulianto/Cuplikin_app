import type { FastifyInstance } from "fastify";
import { Redis } from "ioredis";
import { LIMITS, PushTokenRegisterSchema } from "@cuplikin/shared";
import type { ApiEnv } from "../config/env.js";
import { createAuthGuard } from "../plugins/auth.js";
import type { AppRepositories } from "../repositories/interfaces.js";
import type { QueueService } from "../services/queue.js";

function mapStageLabel(type: string, status: string, progress: number): string {
  if (status === "failed") return "Proses gagal";
  if (status === "completed") return "Selesai";
  if (type === "render_clip") return "Merender klip 9:16";
  if (progress < 30) return "Mengunggah / Memvalidasi video";
  if (progress < 65) return "Transkrip audio (Speech-to-Text)";
  return "Analisis AI memilih momen";
}

function estimateRemainingSec(
  durationSec: number | null,
  progress: number,
  status: string
): number {
  if (status === "completed" || status === "failed") return 0;
  const videoMin = Math.max(1, (durationSec ?? 600) / 60);
  const estimatedTotalSec = Math.round(videoMin * 20);
  return Math.max(5, Math.round((estimatedTotalSec * (100 - progress)) / 100));
}

export interface JobRoutesDeps {
  env: ApiEnv;
  repos: AppRepositories;
  queue: QueueService;
}

export async function registerJobRoutes(
  app: FastifyInstance,
  deps: JobRoutesDeps
): Promise<void> {
  const { env, repos, queue } = deps;
  const authGuard = createAuthGuard(env, repos.users);

  app.post(
    "/me/push-token",
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = PushTokenRegisterSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Expo push token tidak valid."
        });
      }

      await repos.pushTokens.upsert({
        userId: request.authUser!.id,
        deviceId: request.authUser!.deviceId,
        expoPushToken: parsed.data.expoPushToken
      });

      return { ok: true };
    }
  );

  app.get<{ Params: { id: string } }>(
    "/jobs/:id",
    { preHandler: authGuard },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const job = await repos.jobs.findByIdForUser(request.params.id, userId);
      if (!job) {
        return reply.code(404).send({
          error: "JOB_NOT_FOUND",
          message: "Status pekerjaan tidak ditemukan."
        });
      }

      const project = await repos.projects.findByIdForUser(job.projectId, userId);
      return {
        job,
        stageLabel: mapStageLabel(job.type, job.status, job.progress),
        estimatedRemainingSec: estimateRemainingSec(
          project?.durationSec ?? null,
          job.progress,
          job.status
        )
      };
    }
  );

  app.get<{ Params: { id: string } }>(
    "/jobs/:id/events",
    { preHandler: authGuard },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const job = await repos.jobs.findByIdForUser(request.params.id, userId);
      if (!job) {
        return reply.code(404).send({
          error: "JOB_NOT_FOUND",
          message: "Status pekerjaan tidak ditemukan."
        });
      }

      reply.raw.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive"
      });

      const writeEvent = (payload: unknown) => {
        reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`);
      };

      writeEvent({
        jobId: job.id,
        projectId: job.projectId,
        type: job.type,
        status: job.status,
        progress: job.progress,
        stageLabel: mapStageLabel(job.type, job.status, job.progress),
        errorMessage: job.errorMessage
      });

      if (job.status === "completed" || job.status === "failed") {
        reply.raw.end();
        return reply;
      }

      const subscriber = new Redis(env.REDIS_URL);
      const channel = `cuplikin:jobs:${job.id}`;
      await subscriber.subscribe(channel);

      const heartbeat = setInterval(() => {
        reply.raw.write(": ping\n\n");
      }, 15_000);

      const cleanup = () => {
        clearInterval(heartbeat);
        void subscriber.unsubscribe(channel).catch(() => undefined);
        void subscriber.quit().catch(() => undefined);
      };

      subscriber.on("message", (_ch, message) => {
        reply.raw.write(`data: ${message}\n\n`);
        try {
          const parsed = JSON.parse(message) as { status?: string };
          if (parsed.status === "completed" || parsed.status === "failed") {
            cleanup();
            reply.raw.end();
          }
        } catch {
          // ignore invalid JSON payload
        }
      });

      request.raw.on("close", cleanup);
      return reply;
    }
  );

  app.post<{ Params: { id: string } }>(
    "/jobs/:id/retry",
    { preHandler: authGuard },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const oldJob = await repos.jobs.findByIdForUser(request.params.id, userId);
      if (!oldJob) {
        return reply.code(404).send({
          error: "JOB_NOT_FOUND",
          message: "Pekerjaan tidak ditemukan."
        });
      }
      if (oldJob.status !== "failed") {
        return reply.code(409).send({
          error: "JOB_NOT_FAILED",
          message: "Hanya pekerjaan yang gagal yang bisa dicoba ulang."
        });
      }

      const activeCount = await repos.jobs.countActiveByUser(userId);
      if (activeCount >= LIMITS.MAX_ACTIVE_JOBS_PER_USER) {
        return reply.code(429).send({
          error: "TOO_MANY_ACTIVE_JOBS",
          message: "Maksimal 2 job aktif bersamaan."
        });
      }

      const newJob = await repos.jobs.create({
        projectId: oldJob.projectId,
        type: oldJob.type,
        status: "queued",
        progress: 0,
        payload: oldJob.payload
      });

      if (oldJob.type === "render_clip" || oldJob.type === "generate_proxy") {
        await queue.enqueueVideoRender({
          jobId: newJob.id,
          projectId: oldJob.projectId,
          userId,
          type: oldJob.type,
          data: oldJob.payload
        });
      } else {
        await queue.enqueueAiPipeline({
          jobId: newJob.id,
          projectId: oldJob.projectId,
          userId,
          type: oldJob.type,
          data: oldJob.payload
        });
      }

      return reply.code(202).send({ job: newJob });
    }
  );
}
