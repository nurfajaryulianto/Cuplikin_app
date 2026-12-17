import type {
  BriefRules,
  GeminiMoment,
  JobStatus,
  JobType,
  ProjectSourceType,
  ProjectStatus,
  ProjectSummary,
  StyleConfig,
  TranscriptWord
} from "@cuplikin/shared";

export interface UserRecord {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  passwordHash: string | null;
  authProvider: string;
  deviceId: string | null;
  createdAt: Date;
  deletedAt: Date | null;
}

export interface SessionRecord {
  id: string;
  userId: string;
  refreshTokenHash: string;
  deviceId: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface AiCredentialRecord {
  userId: string;
  provider: string;
  encryptedKey: string;
  iv: string;
  authTag: string;
  keyLast4: string;
  updatedAt: Date;
}

export interface ProjectRecord {
  id: string;
  userId: string;
  profileId: string | null;
  title: string;
  sourceType: ProjectSourceType;
  sourceUri: string | null;
  proxyUri: string | null;
  durationSec: number | null;
  language: string;
  status: ProjectStatus;
  expiresAt: Date;
  createdAt: Date;
}

export interface MomentRecord {
  id: string;
  projectId: string;
  startSec: number;
  endSec: number;
  headline: string;
  caption: string;
  hashtags: string[];
  viralScore: number;
  reason: string;
  selected: boolean;
}

export interface ClipRecord {
  id: string;
  momentId: string;
  styleId: string | null;
  framing: string;
  status: string;
  outputUri: string | null;
  durationSec: number | null;
  expiresAt: Date;
  createdAt: Date;
}

export interface JobRecord {
  id: string;
  projectId: string;
  type: JobType;
  status: JobStatus;
  progress: number;
  errorCode: string | null;
  errorMessage: string | null;
  attempts: number;
  payload: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface StyleRecord {
  id: string;
  userId: string | null;
  name: string;
  config: StyleConfig;
  createdAt: Date;
}

export interface AccountProfileRecord {
  id: string;
  userId: string;
  name: string;
  niche: string;
  handles: Record<string, string>;
  brandKit: Record<string, unknown>;
  defaultStyleId: string | null;
  defaultHashtags: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface BriefRecord {
  id: string;
  projectId: string;
  rawFileUri: string;
  rules: BriefRules;
  checkResults: unknown[];
  createdAt: Date;
}

export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findByPhone(phone: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  create(input: {
    name: string;
    email: string | null;
    phone?: string | null;
    passwordHash: string | null;
    authProvider: string;
    deviceId: string;
  }): Promise<UserRecord>;
  updateDeviceId(userId: string, deviceId: string): Promise<void>;
  deleteAccount(userId: string): Promise<void>;
}

export interface SessionRepository {
  create(input: {
    id?: string;
    userId: string;
    refreshTokenHash: string;
    deviceId: string;
    expiresAt: Date;
  }): Promise<SessionRecord>;
  findActiveById(sessionId: string): Promise<SessionRecord | null>;
  revokeById(sessionId: string): Promise<void>;
  revokeAllForUser(userId: string): Promise<void>;
}

export interface AiCredentialRepository {
  getByUser(userId: string, provider?: string): Promise<AiCredentialRecord | null>;
  upsert(input: {
    userId: string;
    provider?: string;
    encryptedKey: string;
    iv: string;
    authTag: string;
    keyLast4: string;
  }): Promise<AiCredentialRecord>;
  deleteByUser(userId: string, provider?: string): Promise<void>;
}

export interface ProjectRepository {
  create(input: {
    userId: string;
    profileId?: string | null;
    title: string;
    sourceType: ProjectSourceType;
    sourceUri: string | null;
    durationSec?: number | null;
    language: string;
    status: ProjectStatus;
    expiresAt: Date;
  }): Promise<ProjectRecord>;
  findByIdForUser(projectId: string, userId: string): Promise<ProjectRecord | null>;
  listByUser(userId: string): Promise<ProjectSummary[]>;
  updateStatusAndSource(
    projectId: string,
    patch: Partial<
      Pick<
        ProjectRecord,
        "status" | "sourceType" | "sourceUri" | "proxyUri" | "durationSec" | "profileId"
      >
    >
  ): Promise<ProjectRecord | null>;
  deleteForUser(projectId: string, userId: string): Promise<boolean>;
}

export interface ConsentRepository {
  record(input: {
    userId: string;
    projectId: string;
    textVersion: string;
  }): Promise<void>;
}

export interface TranscriptRepository {
  findByProjectId(projectId: string): Promise<{ words: TranscriptWord[]; fullText: string } | null>;
  upsert(projectId: string, words: TranscriptWord[], fullText: string): Promise<void>;
}

export interface MomentRepository {
  listByProject(projectId: string): Promise<MomentRecord[]>;
  findByIdForUser(momentId: string, userId: string): Promise<MomentRecord | null>;
  replaceAiMoments(projectId: string, moments: GeminiMoment[]): Promise<MomentRecord[]>;
  createManual(input: {
    projectId: string;
    startSec: number;
    endSec: number;
    headline: string;
    caption?: string;
    hashtags?: string[];
  }): Promise<MomentRecord>;
  update(
    momentId: string,
    patch: Partial<Pick<MomentRecord, "startSec" | "endSec" | "headline" | "caption" | "hashtags" | "selected">>
  ): Promise<MomentRecord | null>;
}

export interface ClipRepository {
  listByProject(projectId: string): Promise<ClipRecord[]>;
  findByIdForUser(clipId: string, userId: string): Promise<ClipRecord | null>;
  create(input: {
    momentId: string;
    styleId: string | null;
    framing: string;
    expiresAt: Date;
  }): Promise<ClipRecord>;
  updateStatus(
    clipId: string,
    patch: Partial<Pick<ClipRecord, "status" | "outputUri" | "durationSec">>
  ): Promise<void>;
}

export interface JobRepository {
  create(input: {
    projectId: string;
    type: JobType;
    status?: JobStatus;
    progress?: number;
    payload?: Record<string, unknown>;
  }): Promise<JobRecord>;
  findByIdForUser(jobId: string, userId: string): Promise<JobRecord | null>;
  listByProject(projectId: string): Promise<JobRecord[]>;
  countActiveByUser(userId: string): Promise<number>;
  updateProgress(
    jobId: string,
    patch: Partial<Pick<JobRecord, "status" | "progress" | "errorCode" | "errorMessage" | "attempts">>
  ): Promise<void>;
}

export interface StyleRepository {
  listForUser(userId: string): Promise<StyleRecord[]>;
  countCustomByUser(userId: string): Promise<number>;
  findById(styleId: string): Promise<StyleRecord | null>;
  create(userId: string, name: string, config: StyleConfig): Promise<StyleRecord>;
  updateForUser(
    styleId: string,
    userId: string,
    patch: { name?: string; config?: StyleConfig }
  ): Promise<StyleRecord | null>;
  deleteForUser(styleId: string, userId: string): Promise<boolean>;
}

export interface AccountProfileRepository {
  listByUser(userId: string): Promise<AccountProfileRecord[]>;
  countByUser(userId: string): Promise<number>;
  findByIdForUser(profileId: string, userId: string): Promise<AccountProfileRecord | null>;
  create(input: Omit<AccountProfileRecord, "id" | "createdAt" | "updatedAt">): Promise<AccountProfileRecord>;
  updateForUser(
    profileId: string,
    userId: string,
    patch: Partial<Omit<AccountProfileRecord, "id" | "userId" | "createdAt" | "updatedAt">>
  ): Promise<AccountProfileRecord | null>;
  deleteForUser(profileId: string, userId: string): Promise<boolean>;
}

export interface BriefRepository {
  findByIdForUser(briefId: string, userId: string): Promise<BriefRecord | null>;
  findLatestByProject(projectId: string): Promise<BriefRecord | null>;
  create(input: {
    projectId: string;
    rawFileUri: string;
    rules: BriefRules;
  }): Promise<BriefRecord>;
  updateRulesAndResults(
    briefId: string,
    patch: Partial<Pick<BriefRecord, "rules" | "checkResults">>
  ): Promise<BriefRecord | null>;
}

export interface PushTokenRepository {
  upsert(input: {
    userId: string;
    deviceId: string;
    expoPushToken: string;
  }): Promise<void>;
  listByUser(userId: string): Promise<string[]>;
}

export interface AppRepositories {
  users: UserRepository;
  sessions: SessionRepository;
  aiCredentials: AiCredentialRepository;
  pushTokens: PushTokenRepository;
  projects: ProjectRepository;
  consents: ConsentRepository;
  transcripts: TranscriptRepository;
  moments: MomentRepository;
  clips: ClipRepository;
  jobs: JobRepository;
  styles: StyleRepository;
  profiles: AccountProfileRepository;
  briefs: BriefRepository;
}
