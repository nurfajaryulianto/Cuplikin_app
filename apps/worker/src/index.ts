import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "bullmq";
import pino from "pino";
import { QUEUE_NAMES } from "@cuplikin/shared";

export interface WorkerRuntimeConfig {
  redisUrl: string;
  concurrency: number;
}

export function getWorkerRuntimeConfig(): WorkerRuntimeConfig {
  return {
    redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
    concurrency: Number(process.env.WORKER_CONCURRENCY ?? "2")
  };
}

export function createLogger() {
  return pino({
    level: process.env.LOG_LEVEL ?? "info"
  });
}

export async function startWorkers(): Promise<Worker[]> {
  const logger = createLogger();
  const cfg = getWorkerRuntimeConfig();

  const connection = { url: cfg.redisUrl };

  const aiWorker = new Worker(
    QUEUE_NAMES.AI_PIPELINE,
    async (job) => {
      logger.info({ jobId: job.id, name: job.name }, "AI pipeline job placeholder");
      return { ok: true };
    },
    { connection, concurrency: cfg.concurrency }
  );

  const renderWorker = new Worker(
    QUEUE_NAMES.VIDEO_RENDER,
    async (job) => {
      logger.info({ jobId: job.id, name: job.name }, "Video render job placeholder");
      return { ok: true };
    },
    { connection, concurrency: cfg.concurrency }
  );

  logger.info(
    { queues: [QUEUE_NAMES.AI_PIPELINE, QUEUE_NAMES.VIDEO_RENDER] },
    "Cuplikin worker siap"
  );

  return [aiWorker, renderWorker];
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  startWorkers().catch((err) => {
    console.error("Worker gagal dijalankan:", err);
    process.exitCode = 1;
  });
}
