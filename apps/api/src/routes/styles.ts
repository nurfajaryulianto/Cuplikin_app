import type { FastifyInstance } from "fastify";
import {
  CreateStyleSchema,
  LIMITS,
  UpdateStyleSchema
} from "@cuplikin/shared";
import type { ApiEnv } from "../config/env.js";
import { createAuthGuard } from "../plugins/auth.js";
import type { AppRepositories } from "../repositories/interfaces.js";

export async function registerStyleRoutes(
  app: FastifyInstance,
  deps: { env: ApiEnv; repos: AppRepositories }
): Promise<void> {
  const { env, repos } = deps;
  const authGuard = createAuthGuard(env, repos.users);

  app.get("/styles", { preHandler: authGuard }, async (request) => {
    const styles = await repos.styles.listForUser(request.authUser!.id);
    return { styles };
  });

  app.post("/styles", { preHandler: authGuard }, async (request, reply) => {
    const parsed = CreateStyleSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Konfigurasi gaya tidak valid."
      });
    }

    const userId = request.authUser!.id;
    const count = await repos.styles.countCustomByUser(userId);
    if (count >= LIMITS.MAX_CUSTOM_STYLES) {
      return reply.code(409).send({
        error: "STYLE_LIMIT_REACHED",
        message: `Maksimal ${LIMITS.MAX_CUSTOM_STYLES} gaya buatan sendiri.`
      });
    }

    const style = await repos.styles.create(
      userId,
      parsed.data.name,
      parsed.data.config
    );
    return reply.code(201).send({ style });
  });

  app.patch<{ Params: { id: string } }>(
    "/styles/:id",
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = UpdateStyleSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Data pembaruan gaya tidak valid."
        });
      }

      const existing = await repos.styles.findById(request.params.id);
      if (!existing) {
        return reply.code(404).send({
          error: "STYLE_NOT_FOUND",
          message: "Gaya tidak ditemukan."
        });
      }
      if (existing.userId !== request.authUser!.id) {
        return reply.code(403).send({
          error: "FORBIDDEN",
          message: "Gaya bawaan sistem tidak dapat diubah."
        });
      }

      const updated = await repos.styles.updateForUser(
        existing.id,
        request.authUser!.id,
        parsed.data
      );
      return { style: updated };
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/styles/:id",
    { preHandler: authGuard },
    async (request, reply) => {
      const deleted = await repos.styles.deleteForUser(
        request.params.id,
        request.authUser!.id
      );
      if (!deleted) {
        return reply.code(404).send({
          error: "STYLE_NOT_FOUND",
          message: "Gaya kustom tidak ditemukan atau tidak boleh dihapus."
        });
      }
      return { ok: true };
    }
  );
}
