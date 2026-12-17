import "dotenv/config";
import { z } from "zod";

const WorkerEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace"])
    .default("info"),
  DATABASE_URL: z
    .string()
    .default("postgresql://cuplikin:cuplikin_dev@localhost:5432/cuplikin"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/)
    .default("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"),
  GCS_BUCKET_NAME: z.string().default("cuplikin-media-dev"),
  GCS_PROJECT_ID: z.string().default(""),
  GOOGLE_DRIVE_API_KEY: z.string().default(""),
  GEMINI_MODEL: z.string().default("gemini-2.5-flash"),
  GEMINI_API_KEY: z.string().default(""),
  ALLOW_SERVER_GEMINI_FALLBACK: z.coerce.boolean().default(true),
  GOOGLE_STT_LANGUAGE: z.string().default("id-ID"),
  FACE_SERVICE_URL: z.string().default("http://localhost:8001"),
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(2),
  CLIP_RETENTION_HOURS: z.coerce.number().int().positive().default(48),
  EXPO_ACCESS_TOKEN: z.string().default(""),
  SENTRY_DSN: z.string().default(""),
  SHARED_MEDIA_DIR: z.string().default("/tmp/cuplikin")
});

export type WorkerEnv = z.infer<typeof WorkerEnvSchema>;

export function loadWorkerEnv(): WorkerEnv {
  return WorkerEnvSchema.parse(process.env);
}
