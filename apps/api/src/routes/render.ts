import type { FastifyInstance } from "fastify";
import {
  formatCaptionForPlatform,
  LIMITS,
  PreviewRequestSchema,
  redistributeWordTimestamps,
  RenderProjectSchema,
  TranscriptSegmentEditSchema,
  type StyleConfig
} from "@cuplikin/shared";
import type { ApiEnv } from "../config/env.js";
import { createAuthGuard } from "../plugins/auth.js";
import type { AppRepositories } from "../repositories/interfaces.js";
import type { QueueService } from "../services/queue.js";
import type { StorageService } from "../services/storage.js";

const DEFAULT_STYLE_CONFIG: StyleConfig = {
  subtitleStyle: "karaoke_2_line",
  fontFamily: "Inter",
  fontSize: 44,
  primaryColor: "#FFFFFF",
  highlightColor: "#FACC15",
  backgroundColor: "#111827",
  subtitlePosition: "bottom",
  headlineMode: "intro_4s",
  emojiEnabled: false,
  profanityFilterEnabled: false
};

export interface RenderRoutesDeps {
  env: ApiEnv;
  repos: AppRepositories;
  storage: StorageService;
  queue: QueueService;
}

export async function registerRenderRoutes(
  app: FastifyInstance,
  deps: RenderRoutesDeps
): Promise<void> {
  const { env, repos, storage, queue } = deps;
  const authGuard = createAuthGuard(env, repos.users);

  app.post<{ Params: { id: string } }>(
    "/projects/:id/preview",
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = PreviewRequestSchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Parameter preview tidak valid."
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

      const proxyUrl = project.proxyUri
        ? await storage.getSignedReadUrl(project.proxyUri, 1800)
        : project.sourceUri?.startsWith("gs://")
          ? await storage.getSignedReadUrl(project.sourceUri, 1800)
          : null;

      const transcript = await repos.transcripts.findByProjectId(project.id);
      const moments = await repos.moments.listByProject(project.id);
      const targetMoment = parsed.data.momentId
        ? moments.find((m) => m.id === parsed.data.momentId) ?? null
        : moments[0] ?? null;

      const segmentWords =
        transcript && targetMoment
          ? transcript.words.filter(
              (w) =>
                w.end >= targetMoment.startSec && w.start <= targetMoment.endSec
            )
          : transcript?.words ?? [];

      return {
        proxyUrl,
        isProxyReady: Boolean(project.proxyUri),
        moment: targetMoment,
        words: segmentWords
      };
    }
  );

  app.patch<{ Params: { id: string } }>(
    "/projects/:id/transcript",
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = TranscriptSegmentEditSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Data edit teks subtitle tidak valid."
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

      const existing = await repos.transcripts.findByProjectId(project.id);
      const allWords = existing?.words ?? [];
      const inRange = allWords.filter(
        (w) => w.end >= parsed.data.startSec && w.start <= parsed.data.endSec
      );
      const outsideBefore = allWords.filter((w) => w.end < parsed.data.startSec);
      const outsideAfter = allWords.filter((w) => w.start > parsed.data.endSec);

      const redistributed = redistributeWordTimestamps(
        inRange,
        parsed.data.editedText,
        parsed.data.startSec,
        parsed.data.endSec
      );

      const merged = [...outsideBefore, ...redistributed, ...outsideAfter].sort(
        (a, b) => a.start - b.start
      );
      const fullText = merged.map((w) => w.word).join(" ");
      await repos.transcripts.upsert(project.id, merged, fullText);

      return {
        words: redistributed,
        fullText
      };
    }
  );

  app.post<{ Params: { id: string } }>(
    "/projects/:id/render",
    { preHandler: authGuard },
    async (request, reply) => {
      const parsed = RenderProjectSchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Konfigurasi render tidak valid.",
          issues: parsed.error.issues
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

      if (project.sourceType === "youtube_analysis" || !project.sourceUri) {
        return reply.code(409).send({
          error: "SOURCE_VIDEO_REQUIRED",
          message:
            "Lampirkan file video sumber lewat Galeri atau tautan Google Drive sebelum merender klip 9:16."
        });
      }

      const activeCount = await repos.jobs.countActiveByUser(userId);
      if (activeCount >= LIMITS.MAX_ACTIVE_JOBS_PER_USER) {
        return reply.code(429).send({
          error: "TOO_MANY_ACTIVE_JOBS",
          message: "Maksimal 2 job aktif bersamaan."
        });
      }

      const allMoments = await repos.moments.listByProject(project.id);
      const targetMoments = parsed.data.momentIds
        ? allMoments.filter((m) => parsed.data.momentIds!.includes(m.id))
        : allMoments.filter((m) => m.selected);

      if (targetMoments.length === 0) {
        return reply.code(400).send({
          error: "NO_MOMENTS_SELECTED",
          message: "Pilih minimal satu momen sebelum menekan Buat Klip."
        });
      }

      const profile = project.profileId
        ? await repos.profiles.findByIdForUser(project.profileId, userId)
        : null;
      const resolvedStyleId =
        parsed.data.styleId ?? profile?.defaultStyleId ?? null;
      const styleRec = resolvedStyleId
        ? await repos.styles.findById(resolvedStyleId)
        : null;
      const styleConfig = styleRec?.config ?? DEFAULT_STYLE_CONFIG;

      const brandKit = (profile?.brandKit ?? {}) as {
        watermark?: string;
        defaultSource?: string;
      };
      const watermarkText = parsed.data.watermarkText ?? brandKit.watermark;
      const sourceChannelText =
        parsed.data.sourceChannelText ?? brandKit.defaultSource;

      await repos.projects.updateStatusAndSource(project.id, {
        status: "rendering"
      });

      const createdClips = [];
      const createdJobs = [];

      for (const moment of targetMoments) {
        const clip = await repos.clips.create({
          momentId: moment.id,
          styleId: resolvedStyleId,
          framing: parsed.data.framing,
          expiresAt: project.expiresAt
        });
        const renderPayload = {
          clipId: clip.id,
          momentId: moment.id,
          startSec: moment.startSec,
          endSec: moment.endSec,
          headline: moment.headline,
          framing: parsed.data.framing,
          style: styleConfig,
          watermarkText,
          sourceChannelText,
          watermarkPosition: parsed.data.watermarkPosition
        };
        const job = await repos.jobs.create({
          projectId: project.id,
          type: "render_clip",
          status: "queued",
          progress: 0,
          payload: renderPayload
        });
        await queue.enqueueVideoRender({
          jobId: job.id,
          projectId: project.id,
          userId,
          type: "render_clip",
          data: renderPayload
        });
        createdClips.push(clip);
        createdJobs.push(job);
      }

      return reply.code(202).send({
        clips: createdClips,
        jobs: createdJobs
      });
    }
  );

  app.get<{ Params: { id: string } }>(
    "/clips/:id",
    { preHandler: authGuard },
    async (request, reply) => {
      const userId = request.authUser!.id;
      const clip = await repos.clips.findByIdForUser(request.params.id, userId);
      if (!clip) {
        return reply.code(404).send({
          error: "CLIP_NOT_FOUND",
          message: "Klip tidak ditemukan."
        });
      }

      const moment = await repos.moments.findByIdForUser(clip.momentId, userId);
      const brief = moment
        ? await repos.briefs.findLatestByProject(moment.projectId)
        : null;
      const project = moment
        ? await repos.projects.findByIdForUser(moment.projectId, userId)
        : null;
      const profile = project?.profileId
        ? await repos.profiles.findByIdForUser(project.profileId, userId)
        : null;

      const baseCaption = moment?.caption ?? "";
      const baseTags = [
        ...(profile?.defaultHashtags ?? []),
        ...(moment?.hashtags ?? [])
      ];

      const captions = {
        tiktok: formatCaptionForPlatform({
          caption: baseCaption,
          hashtags: baseTags,
          platform: "tiktok",
          mandatoryHashtags: brief?.rules.hashtag_wajib,
          mandatoryMentions: brief?.rules.mention_wajib
        }),
        reels: formatCaptionForPlatform({
          caption: baseCaption,
          hashtags: baseTags,
          platform: "reels",
          mandatoryHashtags: brief?.rules.hashtag_wajib,
          mandatoryMentions: brief?.rules.mention_wajib
        }),
        shorts: formatCaptionForPlatform({
          caption: baseCaption,
          hashtags: baseTags,
          platform: "shorts",
          mandatoryHashtags: brief?.rules.hashtag_wajib,
          mandatoryMentions: brief?.rules.mention_wajib
        })
      };

      const remainingHours = Math.max(
        0,
        Math.round(((clip.expiresAt.getTime() - Date.now()) / 3_600_000) * 10) /
          10
      );

      return {
        clip,
        moment,
        captions,
        remainingHours
      };
    }
  );

  app.get<{ Params: { id: string } }>(
    "/clips/:id/download",
    { preHandler: authGuard },
    async (request, reply) => {
      const clip = await repos.clips.findByIdForUser(
        request.params.id,
        request.authUser!.id
      );
      if (!clip) {
        return reply.code(404).send({
          error: "CLIP_NOT_FOUND",
          message: "Klip tidak ditemukan."
        });
      }
      if (!clip.outputUri || clip.status !== "completed") {
        return reply.code(409).send({
          error: "CLIP_NOT_READY",
          message: "Klip belum selesai dirender."
        });
      }

      const downloadUrl = await storage.getSignedReadUrl(clip.outputUri, 900);
      return {
        clipId: clip.id,
        downloadUrl,
        expiresAt: clip.expiresAt.toISOString()
      };
    }
  );
}
