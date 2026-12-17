import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { APP_NAME } from "@cuplikin/shared";
import { loadEnv, type ApiEnv } from "./config/env.js";
import { getPool } from "./db/pool.js";
import type { AppRepositories } from "./repositories/interfaces.js";
import { createPostgresRepositories } from "./repositories/postgres.js";
import { GoogleDriveService, type DriveService } from "./services/drive.js";
import {
  GoogleGeminiKeyValidator,
  type GeminiKeyValidator
} from "./services/geminiKeyValidator.js";
import {
  GoogleGeminiBriefService,
  type BriefAiService
} from "./services/geminiBrief.js";
import {
  GoogleGeminiCopyService,
  type GeminiCopyService
} from "./services/geminiCopy.js";
import { BullmqQueueService, type QueueService } from "./services/queue.js";
import { captureExceptionSafe, initSentry } from "./services/sentry.js";
import { GcsStorageService, type StorageService } from "./services/storage.js";
import { WebhookWaOtpService, type WaOtpService } from "./services/waOtp.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerBriefRoutes } from "./routes/briefs.js";
import { registerGeminiKeyRoutes } from "./routes/geminiKey.js";
import { registerJobRoutes } from "./routes/jobs.js";
import { registerMomentRoutes } from "./routes/moments.js";
import { registerProfileRoutes } from "./routes/profiles.js";
import { registerProjectRoutes } from "./routes/projects.js";
import { registerRenderRoutes } from "./routes/render.js";
import { registerStyleRoutes } from "./routes/styles.js";

export interface AppDeps {
  env?: ApiEnv;
  repos?: AppRepositories;
  storage?: StorageService;
  drive?: DriveService;
  geminiKeyValidator?: GeminiKeyValidator;
  geminiCopy?: GeminiCopyService;
  briefAi?: BriefAiService;
  queue?: QueueService;
  waOtp?: WaOtpService;
  googleVerifier?: (idToken: string) => Promise<{ email: string; name: string }>;
}

export async function buildApp(overrides: AppDeps = {}): Promise<FastifyInstance> {
  const env = overrides.env ?? loadEnv();
  initSentry(env.SENTRY_DSN, env.NODE_ENV);
  const repos = overrides.repos ?? createPostgresRepositories(getPool());
  const storage =
    overrides.storage ??
    new GcsStorageService(env.GCS_BUCKET_NAME, env.GCS_PROJECT_ID || undefined);
  const drive =
    overrides.drive ?? new GoogleDriveService(env.GOOGLE_DRIVE_API_KEY);
  const geminiKeyValidator =
    overrides.geminiKeyValidator ??
    new GoogleGeminiKeyValidator(env.GEMINI_MODEL);
  const geminiCopy =
    overrides.geminiCopy ?? new GoogleGeminiCopyService(env, repos.aiCredentials);
  const briefAi =
    overrides.briefAi ??
    new GoogleGeminiBriefService(env, repos.aiCredentials, storage);
  const queue = overrides.queue ?? new BullmqQueueService(env.REDIS_URL);
  const waOtp =
    overrides.waOtp ??
    (env.FEATURE_WA_OTP
      ? new WebhookWaOtpService(
          env.REDIS_URL,
          env.WA_OTP_WEBHOOK_URL,
          env.WA_OTP_WEBHOOK_TOKEN
        )
      : undefined);

  const app = Fastify({
    logger: {
      level: env.NODE_ENV === "test" ? "silent" : env.LOG_LEVEL
    }
  });

  app.addHook("onError", async (_request, _reply, error) => {
    captureExceptionSafe(error);
  });

  await app.register(cors, {
    origin: env.CORS_ORIGIN === "*" ? true : env.CORS_ORIGIN.split(",")
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute"
  });

  app.get("/health", async () => ({
    status: "ok",
    app: APP_NAME,
    env: env.NODE_ENV,
    timestamp: new Date().toISOString()
  }));

  await registerAuthRoutes(app, {
    env,
    repos,
    storage,
    waOtp,
    googleVerifier: overrides.googleVerifier
  });
  await registerGeminiKeyRoutes(app, {
    env,
    repos,
    geminiKeyValidator
  });
  await registerProjectRoutes(app, {
    env,
    repos,
    storage,
    drive,
    queue
  });
  await registerMomentRoutes(app, {
    env,
    repos,
    queue,
    geminiCopy
  });
  await registerRenderRoutes(app, {
    env,
    repos,
    storage,
    queue
  });
  await registerJobRoutes(app, {
    env,
    repos,
    queue
  });
  await registerStyleRoutes(app, { env, repos });
  await registerProfileRoutes(app, { env, repos });
  await registerBriefRoutes(app, { env, repos, storage, briefAi });

  if (!overrides.queue || !overrides.waOtp) {
    app.addHook("onClose", async () => {
      if (!overrides.queue) await queue.close();
      if (!overrides.waOtp && waOtp?.close) await waOtp.close();
    });
  }

  return app;
}
