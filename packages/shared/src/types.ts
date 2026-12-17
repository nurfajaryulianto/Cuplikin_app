import { z } from "zod";
import {
  BriefRulesSchema,
  FramingModeSchema,
  GeminiMomentSchema,
  GeminiMomentsResponseSchema,
  JobStatusSchema,
  JobTypeSchema,
  ProjectStatusSchema,
  StyleConfigSchema,
  SubtitleStylePresetSchema,
  TranscriptWordSchema
} from "./schemas.js";

export type FramingMode = z.infer<typeof FramingModeSchema>;
export type SubtitleStylePreset = z.infer<typeof SubtitleStylePresetSchema>;
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;
export type JobType = z.infer<typeof JobTypeSchema>;
export type JobStatus = z.infer<typeof JobStatusSchema>;
export type TranscriptWord = z.infer<typeof TranscriptWordSchema>;
export type GeminiMoment = z.infer<typeof GeminiMomentSchema>;
export type GeminiMomentsResponse = z.infer<typeof GeminiMomentsResponseSchema>;
export type BriefRules = z.infer<typeof BriefRulesSchema>;
export type StyleConfig = z.infer<typeof StyleConfigSchema>;

export interface UserPublic {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  authProvider: string;
  createdAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresInSec: number;
}

export interface GeminiKeyStatus {
  configured: boolean;
  keyLast4: string | null;
  updatedAt: string | null;
}

export type ProjectSourceType = "upload" | "drive" | "youtube_analysis";

export interface ProjectSummary {
  id: string;
  title: string;
  sourceType: ProjectSourceType;
  status: ProjectStatus;
  durationSec: number | null;
  language: string;
  profileId: string | null;
  clipCount: number;
  expiresAt: string;
  remainingHours: number;
  createdAt: string;
}
