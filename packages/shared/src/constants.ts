export const APP_NAME = "Cuplikin App";

export const LIMITS = {
  MAX_VIDEO_DURATION_SEC: 180 * 60,
  MAX_VIDEO_SIZE_BYTES: 4 * 1024 * 1024 * 1024,
  CLIP_MIN_DURATION_SEC: 15,
  CLIP_MAX_DURATION_SEC: 90,
  MAX_MOMENTS_CANDIDATES: 20,
  MIN_MOMENTS_CANDIDATES: 5,
  MAX_OVERLAP_RATIO: 0.1,
  RETENTION_HOURS: 48,
  RETENTION_REMINDER_HOURS_BEFORE: 6,
  MAX_ACTIVE_JOBS_PER_USER: 2,
  MAX_CUSTOM_STYLES: 10,
  MAX_ACCOUNT_PROFILES: 10,
  GEMINI_ANALYSIS_TIMEOUT_MS: 120_000,
  GEMINI_SHORT_CALL_TIMEOUT_MS: 60_000,
  CHUNK_DURATION_SEC: 15 * 60,
  CHUNK_OVERLAP_SEC: 45
} as const;

export const ALLOWED_VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/x-matroska",
  "video/webm"
] as const;

export const QUEUE_NAMES = {
  AI_PIPELINE: "cuplikin-ai-pipeline",
  VIDEO_RENDER: "cuplikin-video-render",
  CLEANUP: "cuplikin-cleanup"
} as const;

export const CONSENT_TEXT_VERSION = "v1.0-id";
