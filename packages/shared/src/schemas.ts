import { z } from "zod";
import { ALLOWED_VIDEO_MIME_TYPES, LIMITS } from "./constants.js";

export const FramingModeSchema = z.enum([
  "face_follow",
  "podcast_2_person",
  "blur",
  "color",
  "center_crop"
]);

export const SubtitleStylePresetSchema = z.enum([
  "karaoke_1_line",
  "karaoke_2_line",
  "big_word",
  "box_highlight"
]);

export const ProjectStatusSchema = z.enum([
  "uploading",
  "transcribing",
  "analyzing",
  "awaiting_selection",
  "rendering",
  "completed",
  "failed"
]);

export const JobTypeSchema = z.enum([
  "ingest",
  "transcribe",
  "analyze_moments",
  "generate_proxy",
  "render_clip",
  "extract_brief",
  "cleanup"
]);

export const JobStatusSchema = z.enum([
  "queued",
  "active",
  "completed",
  "failed"
]);

export const TranscriptWordSchema = z.object({
  word: z.string().min(1),
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
  speaker: z.string().optional()
});

export const GeminiMomentSchema = z
  .object({
    start_sec: z.number().nonnegative(),
    end_sec: z.number().positive(),
    headline: z.string().min(3).max(120),
    caption: z.string().min(3).max(500),
    hashtags: z.array(z.string().min(2)).min(1).max(12),
    viral_score: z.number().min(0).max(100),
    reason: z.string().min(3).max(300)
  })
  .refine((m) => m.end_sec > m.start_sec, {
    message: "end_sec harus lebih besar dari start_sec"
  });

export const GeminiMomentsResponseSchema = z.object({
  moments: z.array(GeminiMomentSchema)
});

export const RegenerateCopySchema = z.object({
  headline: z.string().min(3).max(120),
  caption: z.string().min(3).max(500),
  hashtags: z.array(z.string().min(2)).min(1).max(12)
});

export const BriefRulesSchema = z.object({
  durasi_min: z.number().int().min(5).max(180).default(15),
  durasi_max: z.number().int().min(10).max(180).default(60),
  rasio: z.string().default("9:16"),
  teks_wajib: z.array(z.string()).default([]),
  hashtag_wajib: z.array(z.string()).default([]),
  mention_wajib: z.array(z.string()).default([]),
  kata_terlarang: z.array(z.string()).default([]),
  sumber_wajib: z.string().nullable().default(null),
  catatan_lain: z.string().nullable().default(null)
});

export const StyleConfigSchema = z.object({
  subtitleStyle: SubtitleStylePresetSchema,
  fontFamily: z.string().default("Inter"),
  fontSize: z.number().int().min(18).max(96).default(44),
  primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default("#FFFFFF"),
  highlightColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default("#FACC15"),
  backgroundColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default("#111827"),
  subtitlePosition: z.enum(["bottom", "middle", "top"]).default("bottom"),
  headlineMode: z.enum(["intro_4s", "full_clip", "none"]).default("intro_4s"),
  emojiEnabled: z.boolean().default(false),
  profanityFilterEnabled: z.boolean().default(false)
});

export const AuthRegisterSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  deviceId: z.string().min(3).max(128)
});

export const AuthLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  deviceId: z.string().min(3).max(128)
});

export const AuthGoogleSchema = z.object({
  idToken: z.string().min(10),
  deviceId: z.string().min(3).max(128)
});

export const AuthRefreshSchema = z.object({
  refreshToken: z.string().min(10),
  deviceId: z.string().min(3).max(128)
});

export const AuthWaOtpRequestSchema = z.object({
  phone: z.string().regex(/^\+?[1-9]\d{8,14}$/, "Nomor WhatsApp tidak valid")
});

export const AuthWaOtpVerifySchema = z.object({
  phone: z.string().regex(/^\+?[1-9]\d{8,14}$/, "Nomor WhatsApp tidak valid"),
  otp: z.string().regex(/^\d{6}$/, "Kode OTP harus 6 digit"),
  name: z.string().min(2).max(80).optional(),
  deviceId: z.string().min(3).max(128)
});

export const GeminiKeyInputSchema = z.object({
  apiKey: z.string().min(20).max(256).trim()
});

export const UploadInitSchema = z.object({
  title: z.string().min(1).max(200),
  mimeType: z.enum(ALLOWED_VIDEO_MIME_TYPES),
  sizeBytes: z.number().int().positive().max(LIMITS.MAX_VIDEO_SIZE_BYTES),
  durationSec: z.number().positive().max(LIMITS.MAX_VIDEO_DURATION_SEC).optional(),
  language: z.string().default("id-ID"),
  profileId: z.string().uuid().optional(),
  consentAccepted: z.literal(true)
});

export const UploadCompleteSchema = z.object({
  projectId: z.string().uuid(),
  durationSec: z.number().positive().max(LIMITS.MAX_VIDEO_DURATION_SEC).optional()
});

export const DriveProjectCreateSchema = z.object({
  title: z.string().min(1).max(200),
  driveUrl: z.string().url(),
  language: z.string().default("id-ID"),
  profileId: z.string().uuid().optional(),
  consentAccepted: z.literal(true)
});

export const YouTubeAnalyzeCreateSchema = z.object({
  title: z.string().min(1).max(200),
  youtubeUrl: z.string().url(),
  language: z.string().default("id-ID"),
  profileId: z.string().uuid().optional(),
  minDurationSec: z
    .number()
    .int()
    .min(10)
    .max(60)
    .default(LIMITS.CLIP_MIN_DURATION_SEC),
  maxDurationSec: z
    .number()
    .int()
    .min(20)
    .max(120)
    .default(LIMITS.CLIP_MAX_DURATION_SEC),
  targetCount: z
    .number()
    .int()
    .min(LIMITS.MIN_MOMENTS_CANDIDATES)
    .max(LIMITS.MAX_MOMENTS_CANDIDATES)
    .default(10),
  consentAccepted: z.literal(true)
});

export const AttachProjectSourceSchema = z.discriminatedUnion("sourceType", [
  z.object({
    sourceType: z.literal("upload"),
    mimeType: z.enum(ALLOWED_VIDEO_MIME_TYPES),
    sizeBytes: z.number().int().positive().max(LIMITS.MAX_VIDEO_SIZE_BYTES),
    durationSec: z.number().positive().max(LIMITS.MAX_VIDEO_DURATION_SEC).optional()
  }),
  z.object({
    sourceType: z.literal("drive"),
    driveUrl: z.string().url()
  })
]);

export const AnalyzeProjectSchema = z.object({
  minDurationSec: z.number().int().min(10).max(60).default(LIMITS.CLIP_MIN_DURATION_SEC),
  maxDurationSec: z.number().int().min(20).max(120).default(LIMITS.CLIP_MAX_DURATION_SEC),
  targetCount: z
    .number()
    .int()
    .min(LIMITS.MIN_MOMENTS_CANDIDATES)
    .max(LIMITS.MAX_MOMENTS_CANDIDATES)
    .default(10),
  useVisualContext: z.boolean().default(false)
});

export const CreateManualMomentSchema = z
  .object({
    startSec: z.number().nonnegative(),
    endSec: z.number().positive(),
    headline: z.string().min(1).max(120).optional(),
    autoHeadline: z.boolean().default(false)
  })
  .refine((m) => m.endSec > m.startSec, {
    message: "Waktu selesai harus lebih besar dari waktu mulai"
  });

export const UpdateMomentSchema = z
  .object({
    startSec: z.number().nonnegative().optional(),
    endSec: z.number().positive().optional(),
    headline: z.string().min(1).max(120).optional(),
    caption: z.string().max(500).optional(),
    hashtags: z.array(z.string()).max(15).optional(),
    selected: z.boolean().optional()
  })
  .refine(
    (m) =>
      m.startSec === undefined ||
      m.endSec === undefined ||
      m.endSec > m.startSec,
    { message: "endSec harus lebih besar dari startSec" }
  );

export const PreviewRequestSchema = z.object({
  momentId: z.string().uuid().optional()
});

export const RenderProjectSchema = z.object({
  momentIds: z.array(z.string().uuid()).min(1).max(20).optional(),
  styleId: z.string().uuid().optional(),
  framing: FramingModeSchema.default("blur"),
  watermarkText: z.string().max(60).optional(),
  sourceChannelText: z.string().max(80).optional(),
  watermarkPosition: z.enum(["top", "bottom"]).default("top")
});

export const TranscriptSegmentEditSchema = z
  .object({
    startSec: z.number().nonnegative(),
    endSec: z.number().positive(),
    editedText: z.string().min(1).max(5000)
  })
  .refine((d) => d.endSec > d.startSec, {
    message: "endSec harus lebih besar dari startSec"
  });

export const PushTokenRegisterSchema = z.object({
  expoPushToken: z.string().min(10).max(255)
});

export const CreateStyleSchema = z.object({
  name: z.string().min(2).max(60),
  config: StyleConfigSchema
});

export const UpdateStyleSchema = z.object({
  name: z.string().min(2).max(60).optional(),
  config: StyleConfigSchema.optional()
});

export const BrandKitSchema = z.object({
  watermark: z.string().max(60).optional(),
  defaultSource: z.string().max(80).optional(),
  primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  fontFamily: z.string().max(50).optional(),
  logoUri: z.string().max(300).optional()
});

export const CreateProfileSchema = z.object({
  name: z.string().min(2).max(80),
  niche: z.string().min(2).max(100),
  handles: z
    .object({
      tiktok: z.string().max(60).optional(),
      instagram: z.string().max(60).optional(),
      youtube: z.string().max(60).optional()
    })
    .default({}),
  brandKit: BrandKitSchema.default({}),
  defaultStyleId: z.string().uuid().nullable().default(null),
  defaultHashtags: z.array(z.string().min(2)).max(15).default([])
});

export const UpdateProfileSchema = CreateProfileSchema.partial();

export const BriefUploadInitSchema = z.object({
  projectId: z.string().uuid(),
  fileName: z.string().min(1).max(120),
  mimeType: z.enum(["application/pdf", "image/jpeg", "image/png", "image/webp"])
});

export const CreateBriefSchema = z
  .object({
    projectId: z.string().uuid(),
    rawFileUri: z.string().max(500).optional(),
    rawText: z.string().min(10).max(15000).optional()
  })
  .refine((b) => Boolean(b.rawFileUri || b.rawText), {
    message: "Unggah file brief atau tempel teks brief"
  });

export const BriefRuleCheckItemSchema = z.object({
  rule: z.string(),
  passed: z.boolean(),
  detail: z.string(),
  suggestion: z.string().nullable().default(null)
});

export const BriefCheckOutputSchema = z.object({
  momentId: z.string(),
  headline: z.string(),
  allPassed: z.boolean(),
  items: z.array(BriefRuleCheckItemSchema)
});
