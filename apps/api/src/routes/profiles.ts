import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  CreateProfileSchema,
  LIMITS,
  UpdateProfileSchema
} from "@cuplikin/shared";
import type { ApiEnv } from "../config/env.js";
import { createAuthGuard } from "../plugins/auth.js";
import type { AppRepositories } from "../repositories/interfaces.js";

const AssignProjectProfileSchema = z.object({
  profileId: z.string().uuid().nullable()
});

export async function registerProfileRoutes(
  app: FastifyInstance,
  deps: { env: ApiEnv; repos: AppRepositories }
): Promise<void> {
  const { env, repos } = deps;
  const authGuard = createAuthGuard(env, repos.users);

  app.get("/profiles", { preHandler: authGuard }, async (request) => {
    const profiles = await repos.profiles.listByUser(request.authUser!.id);
    return { profiles };
  });

  app.post("/profiles", { preHandler: authGuard }, async (request, reply) => {
    const parsed = CreateProfileSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Data profil akun/niche tidak valid.",
        issues: parsed.error.issues
      });
    }

    const userId = request.authUser!.id;
    const count = await repos.profiles.countByUser(userId);
    if (count >= LIMITS.MAX_ACCOUNT_PROFILES) {
      return reply.code(409).send({
        error: "PROFILE_LIMIT_REACHED",
        message: `Maksimal ${LIMITS.MAX_ACCOUNT_PROFILES} profil akun/niche.`
      });
    }

    const profile = await repos.profiles.create({
      userId,
      name: parsed.data.name,
      niche: parsed.data.niche,
      handles: parsed.data.handles as Record<string, string>,
      brandKit: parsed.data.brandKit as Record<string, unknown>,
      defaultStyleId: parsed.data.defaultStyleId,
      defaultHashtags: parsed.data.defaultHashtags
    });

    return reply.code(201).send({ profile });
  });

  app.patch<{ Params: { id: string } }>(
    "/profiles/:id",
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = UpdateProfileSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Data pembaruan profil tidak valid."
        });
      }

      const updated = await repos.profiles.updateForUser(
        request.params.id,
        request.authUser!.id,
        {
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.niche !== undefined
            ? { niche: parsed.data.niche }
            : {}),
          ...(parsed.data.handles !== undefined
            ? { handles: parsed.data.handles as Record<string, string> }
            : {}),
          ...(parsed.data.brandKit !== undefined
            ? { brandKit: parsed.data.brandKit as Record<string, unknown> }
            : {}),
          ...(parsed.data.defaultStyleId !== undefined
            ? { defaultStyleId: parsed.data.defaultStyleId }
            : {}),
          ...(parsed.data.defaultHashtags !== undefined
            ? { defaultHashtags: parsed.data.defaultHashtags }
            : {})
        }
      );

      if (!updated) {
        return reply.code(404).send({
          error: "PROFILE_NOT_FOUND",
          message: "Profil tidak ditemukan."
        });
      }

      return { profile: updated };
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/profiles/:id",
    { preHandler: authGuard },
    async (request, reply) => {
      const deleted = await repos.profiles.deleteForUser(
        request.params.id,
        request.authUser!.id
      );
      if (!deleted) {
        return reply.code(404).send({
          error: "PROFILE_NOT_FOUND",
          message: "Profil tidak ditemukan."
        });
      }
      return { ok: true };
    }
  );

  app.patch<{ Params: { id: string } }>(
    "/projects/:id/profile",
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = AssignProjectProfileSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "profileId tidak valid."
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

      let profile = null;
      if (parsed.data.profileId) {
        profile = await repos.profiles.findByIdForUser(
          parsed.data.profileId,
          userId
        );
        if (!profile) {
          return reply.code(404).send({
            error: "PROFILE_NOT_FOUND",
            message: "Profil brand kit tidak ditemukan."
          });
        }
      }

      const updated = await repos.projects.updateStatusAndSource(project.id, {
        profileId: parsed.data.profileId
      });

      return {
        project: updated,
        appliedDefaults: profile
          ? {
              brandKit: profile.brandKit,
              defaultStyleId: profile.defaultStyleId,
              defaultHashtags: profile.defaultHashtags
            }
          : null
      };
    }
  );
}
