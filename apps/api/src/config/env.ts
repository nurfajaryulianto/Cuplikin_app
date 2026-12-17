import "dotenv/config";
import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_NAME: z.string().default("Cuplikin App"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace"])
    .default("info"),
  API_HOST: z.string().default("0.0.0.0"),
  API_PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGIN: z.string().default("*"),
  DATABASE_URL: z
    .string()
    .default("postgresql://cuplikin:cuplikin_dev@localhost:5432/cuplikin"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default("dev-only-jwt-access-secret-key-change-me"),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default("dev-only-jwt-refresh-secret-key-change-me"),
  JWT_ACCESS_TTL_SEC: z.coerce.number().int().positive().default(900),
  JWT_REFRESH_TTL_SEC: z.coerce.number().int().positive().default(2592000),
  ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/)
    .default("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"),
  FEATURE_GOOGLE_SIGNIN: z.coerce.boolean().default(false),
  GOOGLE_CLIENT_ID: z.string().default(""),
  FEATURE_WA_OTP: z.coerce.boolean().default(false),
  WA_OTP_WEBHOOK_URL: z.string().default(""),
  WA_OTP_WEBHOOK_TOKEN: z.string().default(""),
  SINGLE_DEVICE_SESSION: z.coerce.boolean().default(false),
  GCS_BUCKET_NAME: z.string().default("cuplikin-media-dev"),
  GCS_PROJECT_ID: z.string().default(""),
  GOOGLE_DRIVE_API_KEY: z.string().default(""),
  GEMINI_MODEL: z.string().default("gemini-2.5-flash"),
  GEMINI_API_KEY: z.string().default(""),
  ALLOW_SERVER_GEMINI_FALLBACK: z.coerce.boolean().default(true),
  CLIP_RETENTION_HOURS: z.coerce.number().int().positive().default(48),
  EXPO_ACCESS_TOKEN: z.string().default(""),
  SENTRY_DSN: z.string().default("")
});

export type ApiEnv = z.infer<typeof EnvSchema>;

export function loadEnv(): ApiEnv {
  const parsed = EnvSchema.parse(process.env);
  if (parsed.NODE_ENV === "production") {
    if (
      parsed.JWT_ACCESS_SECRET.startsWith("dev-only-") ||
      parsed.JWT_REFRESH_SECRET.startsWith("dev-only-") ||
      parsed.ENCRYPTION_KEY.startsWith("0123456789abcdef")
    ) {
      throw new Error(
        "Secret default tidak boleh digunakan di environment production"
      );
    }
  }
  return parsed;
}
