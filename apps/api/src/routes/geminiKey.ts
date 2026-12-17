import type { FastifyInstance } from "fastify";
import { GeminiKeyInputSchema, type GeminiKeyStatus } from "@cuplikin/shared";
import type { ApiEnv } from "../config/env.js";
import { createAuthGuard } from "../plugins/auth.js";
import type { AppRepositories } from "../repositories/interfaces.js";
import { encryptApiKey } from "../services/crypto.js";
import type { GeminiKeyValidator } from "../services/geminiKeyValidator.js";

export interface GeminiKeyRoutesDeps {
  env: ApiEnv;
  repos: AppRepositories;
  geminiKeyValidator: GeminiKeyValidator;
}

export async function registerGeminiKeyRoutes(
  app: FastifyInstance,
  deps: GeminiKeyRoutesDeps
): Promise<void> {
  const { env, repos, geminiKeyValidator } = deps;
  const authGuard = createAuthGuard(env, repos.users);

  app.get("/me/gemini-key", { preHandler: authGuard }, async (request) => {
    const cred = await repos.aiCredentials.getByUser(request.authUser!.id);
    const status: GeminiKeyStatus = cred
      ? {
          configured: true,
          keyLast4: cred.keyLast4,
          updatedAt: cred.updatedAt.toISOString()
        }
      : {
          configured: false,
          keyLast4: null,
          updatedAt: null
        };
    return status;
  });

  app.put("/me/gemini-key", { preHandler: authGuard }, async (request, reply) => {
    const parsed = GeminiKeyInputSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Format Gemini API Key tidak valid."
      });
    }

    try {
      await geminiKeyValidator.validateKey(parsed.data.apiKey);
    } catch (err) {
      return reply.code(400).send({
        error: "INVALID_GEMINI_KEY",
        message:
          err instanceof Error
            ? err.message
            : "Gemini API Key gagal diverifikasi."
      });
    }

    const encrypted = encryptApiKey(parsed.data.apiKey, env.ENCRYPTION_KEY);
    const saved = await repos.aiCredentials.upsert({
      userId: request.authUser!.id,
      provider: "gemini",
      ...encrypted
    });

    const status: GeminiKeyStatus = {
      configured: true,
      keyLast4: saved.keyLast4,
      updatedAt: saved.updatedAt.toISOString()
    };

    return reply.send(status);
  });

  app.delete("/me/gemini-key", { preHandler: authGuard }, async (request) => {
    await repos.aiCredentials.deleteByUser(request.authUser!.id);
    const status: GeminiKeyStatus = {
      configured: false,
      keyLast4: null,
      updatedAt: null
    };
    return status;
  });
}
