import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Storage } from "@google-cloud/storage";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { Pool } from "pg";
import pino from "pino";
import { QUEUE_NAMES } from "@cuplikin/shared";
import { loadWorkerEnv } from "./config/env.js";
import { runRetentionCleanupJob } from "./pipelines/cleanup.js";
import { runAiPipelineJob, type AiJobPayload } from "./pipelines/ingestAndAnalyze.js";
import {
  runRenderClipJob,
  type RenderClipJobPayload
} from "./pipelines/renderClip.js";
import { captureWorkerException, initWorkerSentry } from "./services/sentry.js";

export function getWorkerRuntimeConfig() {
  const env = loadWorkerEnv();
  return {
    redisUrl: env.REDIS_URL,
    concurrency: env.WORKER_CONCURRENCY
  };
}

export function createLogger() {
  return pino({
    level: process.env.LOG_LEVEL ?? "info"
  });
}

export async function startWorkers(): Promise<{
  workers: Worker[];
  close: () => Promise<void>;
}> {
  const env = loadWorkerEnv();
  initWorkerSentry(env.SENTRY_DSN, env.NODE_ENV);
  const logger = createLogger();
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  const redis = new Redis(env.REDIS_URL);
  const storage = new Storage(
    env.GCS_PROJECT_ID ? { projectId: env.GCS_PROJECT_ID } : undefined
  );
  const connection = { url: env.REDIS_URL };

  const aiWorker = new Worker<AiJobPayload>(
    QUEUE_NAMES.AI_PIPELINE,
    async (job) => {
      try {
        await runAiPipelineJob({
          payload: job.data,
          pool,
          storage,
          redis,
          env,
          logger
        });
        return { ok: true };
      } catch (err) {
        captureWorkerException(err, { jobId: job.id, type: job.data.type });
        throw err;
      }
    },
    { connection, concurrency: env.WORKER_CONCURRENCY }
  );

  const renderWorker = new Worker<RenderClipJobPayload>(
    QUEUE_NAMES.VIDEO_RENDER,
    async (job) => {
      try {
        await runRenderClipJob({
          payload: job.data,
          pool,
          storage,
          redis,
          env,
          logger
        });
        return { ok: true };
      } catch (err) {
        captureWorkerException(err, { jobId: job.id, type: job.data.type });
        throw err;
      }
    },
    { connection, concurrency: env.WORKER_CONCURRENCY }
  );

  const cleanupQueue = new Queue(QUEUE_NAMES.CLEANUP, { connection });
  await cleanupQueue.upsertJobScheduler(
    "cuplikin-retention-48h",
    { every: 30 * 60 * 1000 },
    { name: "retention-cleanup" }
  );

  const cleanupWorker = new Worker(
    QUEUE_NAMES.CLEANUP,
    async () => {
      return runRetentionCleanupJob({ pool, storage, env, logger });
    },
    { connection, concurrency: 1 }
  );

  logger.info(
    {
      queues: [
        QUEUE_NAMES.AI_PIPELINE,
        QUEUE_NAMES.VIDEO_RENDER,
        QUEUE_NAMES.CLEANUP
      ]
    },
    "Cuplikin worker aktif"
  );

  return {
    workers: [aiWorker, renderWorker, cleanupWorker],
    close: async () => {
      await Promise.all([
        aiWorker.close(),
        renderWorker.close(),
        cleanupWorker.close(),
        cleanupQueue.close()
      ]);
      await redis.quit();
      await pool.end();
    }
  };
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  startWorkers()
    .then((runtime) => {
      const shutdown = async () => {
        await runtime.close();
        process.exit(0);
      };
      process.on("SIGINT", () => void shutdown());
      process.on("SIGTERM", () => void shutdown());
    })
    .catch((err) => {
      console.error("Worker gagal dijalankan:", err);
      process.exitCode = 1;
    });
}
