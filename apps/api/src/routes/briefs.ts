import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import {
  BriefRulesSchema,
  BriefUploadInitSchema,
  CreateBriefSchema
} from "@cuplikin/shared";
import type { ApiEnv } from "../config/env.js";
import { createAuthGuard } from "../plugins/auth.js";
import type { AppRepositories } from "../repositories/interfaces.js";
import type { BriefAiService } from "../services/geminiBrief.js";
import { extractTranscriptExcerpt } from "../services/geminiCopy.js";
import type { StorageService } from "../services/storage.js";

export interface BriefRoutesDeps {
  env: ApiEnv;
  repos: AppRepositories;
  storage: StorageService;
  briefAi: BriefAiService;
}

export async function registerBriefRoutes(
  app: FastifyInstance,
  deps: BriefRoutesDeps
): Promise<void> {
  const { env, repos, storage, briefAi } = deps;
  const authGuard = createAuthGuard(env, repos.users);

  app.post(
    "/briefs/upload-init",
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = BriefUploadInitSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Format file brief harus PDF atau gambar (JPG/PNG/WebP)."
        });
      }

      const userId = request.authUser!.id;
      const project = await repos.projects.findByIdForUser(
        parsed.data.projectId,
        userId
      );
      if (!project) {
        return reply.code(404).send({
          error: "PROJECT_NOT_FOUND",
          message: "Proyek tidak ditemukan."
        });
      }

      const objectPath = `users/${userId}/projects/${project.id}/brief-${crypto.randomUUID()}-${parsed.data.fileName}`;
      const res = await storage.createResumableUploadUrl({
        objectPath,
        contentType: parsed.data.mimeType,
        origin: request.headers.origin
      });

      return reply.code(201).send(res);
    }
  );

  app.post("/briefs", { preHandler: authGuard }, async (request, reply) => {
    const parsed = CreateBriefSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Masukkan teks brief atau unggah file PDF/foto brief."
      });
    }

    const userId = request.authUser!.id;
    const project = await repos.projects.findByIdForUser(
      parsed.data.projectId,
      userId
    );
    if (!project) {
      return reply.code(404).send({
        error: "PROJECT_NOT_FOUND",
        message: "Proyek tidak ditemukan."
      });
    }

    try {
      const rules = await briefAi.extractBriefRules({
        userId,
        rawText: parsed.data.rawText,
        rawFileUri: parsed.data.rawFileUri
      });

      const brief = await repos.briefs.create({
        projectId: project.id,
        rawFileUri: parsed.data.rawFileUri ?? "inline-text",
        rules
      });

      return reply.code(201).send({ brief });
    } catch (err) {
      return reply.code(400).send({
        error: "BRIEF_EXTRACTION_FAILED",
        message:
          err instanceof Error
            ? err.message
            : "Gagal mengekstrak aturan brief."
      });
    }
  });

  app.get<{ Params: { id: string } }>(
    "/briefs/:id",
    { preHandler: authGuard },
    async (request, reply) => {
      const brief = await repos.briefs.findByIdForUser(
        request.params.id,
        request.authUser!.id
      );
      if (!brief) {
        return reply.code(404).send({
          error: "BRIEF_NOT_FOUND",
          message: "Brief tidak ditemukan."
        });
      }
      return { brief };
    }
  );

  app.patch<{ Params: { id: string } }>(
    "/briefs/:id",
    { preHandler: authGuard },
    async (request, reply) => {
      const existing = await repos.briefs.findByIdForUser(
        request.params.id,
        request.authUser!.id
      );
      if (!existing) {
        return reply.code(404).send({
          error: "BRIEF_NOT_FOUND",
          message: "Brief tidak ditemukan."
        });
      }

      const parsed = BriefRulesSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Struktur aturan brief tidak valid."
        });
      }

      const updated = await repos.briefs.updateRulesAndResults(existing.id, {
        rules: parsed.data
      });
      return { brief: updated };
    }
  );

  app.post<{ Params: { id: string } }>(
    "/briefs/:id/check",
    { preHandler: authGuard },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const brief = await repos.briefs.findByIdForUser(request.params.id, userId);
      if (!brief) {
        return reply.code(404).send({
          error: "BRIEF_NOT_FOUND",
          message: "Brief tidak ditemukan."
        });
      }

      const project = await repos.projects.findByIdForUser(
        brief.projectId,
        userId
      );
      const profile = project?.profileId
        ? await repos.profiles.findByIdForUser(project.profileId, userId)
        : null;
      const brandKit = (profile?.brandKit ?? {}) as { defaultSource?: string };

      const [moments, transcript] = await Promise.all([
        repos.moments.listByProject(brief.projectId),
        repos.transcripts.findByProjectId(brief.projectId)
      ]);

      const checkResults = [];
      for (const moment of moments.filter((m) => m.selected)) {
        const excerpt = transcript
          ? extractTranscriptExcerpt(
              transcript.words,
              moment.startSec,
              moment.endSec
            )
          : moment.headline;

        const mergedTags = Array.from(
          new Set([
            ...(profile?.defaultHashtags ?? []),
            ...brief.rules.hashtag_wajib,
            ...moment.hashtags
          ])
        );
        const items = await briefAi.checkClipCompliance({
          userId,
          rules: brief.rules,
          durationSec: moment.endSec - moment.startSec,
          transcriptText: excerpt,
          caption: moment.caption,
          hashtags: mergedTags,
          sourceChannelText: brandKit.defaultSource
        });

        checkResults.push({
          momentId: moment.id,
          headline: moment.headline,
          allPassed: items.every((i) => i.passed),
          items
        });
      }

      const updated = await repos.briefs.updateRulesAndResults(brief.id, {
        checkResults
      });

      return { brief: updated, checkResults };
    }
  );
}
