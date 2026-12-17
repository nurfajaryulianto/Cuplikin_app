import "dotenv/config";
import { z } from "zod";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_NAME: z.string().default("Cuplikin App"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  API_HOST: z.string().default("0.0.0.0"),
  API_PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGIN: z.string().default("*"),
  DATABASE_URL: z
    .string()
    .default("postgresql://cuplikin:cuplikin_dev@localhost:5432/cuplikin"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  FEATURE_WA_OTP: z.coerce.boolean().default(false),
  SINGLE_DEVICE_SESSION: z.coerce.boolean().default(false)
});

export type ApiEnv = z.infer<typeof EnvSchema>;

export function loadEnv(): ApiEnv {
  return EnvSchema.parse(process.env);
}
