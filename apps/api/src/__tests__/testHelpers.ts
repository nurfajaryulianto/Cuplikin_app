import crypto from "node:crypto";
import type {
  BriefRules,
  GeminiMoment,
  ProjectSummary,
  StyleConfig
} from "@cuplikin/shared";
import { loadEnv } from "../config/env.js";
import type { AppDeps } from "../app.js";
import type {
  AccountProfileRecord,
  AiCredentialRecord,
  AppRepositories,
  BriefRecord,
  ClipRecord,
  JobRecord,
  MomentRecord,
  ProjectRecord,
  SessionRecord,
  StyleRecord,
  UserRecord
} from "../repositories/interfaces.js";
import type { DriveService } from "../services/drive.js";
import { extractGoogleDriveFileId } from "../services/drive.js";
import type { GeminiKeyValidator } from "../services/geminiKeyValidator.js";
import type { EnqueueJobPayload, QueueService } from "../services/queue.js";
import type { StorageService } from "../services/storage.js";

export function createInMemoryRepos(): AppRepositories {
  const users = new Map<string, UserRecord>();
  const sessions = new Map<string, SessionRecord>();
  const creds = new Map<string, AiCredentialRecord>();
  const pushTokensMap = new Map<string, string>();
  const projects = new Map<string, ProjectRecord>();
  const consents: Array<{ userId: string; projectId: string; textVersion: string }> = [];
  const transcripts = new Map<string, { words: never[]; fullText: string }>();
  const moments = new Map<string, MomentRecord>();
  const clips = new Map<string, ClipRecord>();
  const jobs = new Map<string, JobRecord>();
  const styles = new Map<string, StyleRecord>();
  const profiles = new Map<string, AccountProfileRecord>();
  const briefs = new Map<string, BriefRecord>();

  // Seed default styles
  const defaultStyleConfig: StyleConfig = {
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
  styles.set("00000000-0000-0000-0000-000000000001", {
    id: "00000000-0000-0000-0000-000000000001",
    userId: null,
    name: "Karaoke Emas",
    config: defaultStyleConfig,
    createdAt: new Date()
  });

  return {
    users: {
      async findByEmail(email) {
        for (const u of users.values()) {
          if (u.email === email.toLowerCase() && !u.deletedAt) return u;
        }
        return null;
      },
      async findByPhone(phone) {
        for (const u of users.values()) {
          if (u.phone === phone && !u.deletedAt) return u;
        }
        return null;
      },
      async findById(id) {
        const u = users.get(id);
        return u && !u.deletedAt ? u : null;
      },
      async create(input) {
        const u: UserRecord = {
          id: crypto.randomUUID(),
          name: input.name,
          email: input.email ? input.email.toLowerCase() : null,
          phone: input.phone ?? null,
          passwordHash: input.passwordHash,
          authProvider: input.authProvider,
          deviceId: input.deviceId,
          createdAt: new Date(),
          deletedAt: null
        };
        users.set(u.id, u);
        return u;
      },
      async updateDeviceId(userId, deviceId) {
        const u = users.get(userId);
        if (u) u.deviceId = deviceId;
      },
      async deleteAccount(userId) {
        users.delete(userId);
      }
    },
    sessions: {
      async create(input) {
        const s: SessionRecord = {
          id: input.id ?? crypto.randomUUID(),
          userId: input.userId,
          refreshTokenHash: input.refreshTokenHash,
          deviceId: input.deviceId,
          expiresAt: input.expiresAt,
          revokedAt: null
        };
        sessions.set(s.id, s);
        return s;
      },
      async findActiveById(sessionId) {
        const s = sessions.get(sessionId);
        if (!s || s.revokedAt || s.expiresAt.getTime() <= Date.now()) {
          return null;
        }
        return s;
      },
      async revokeById(sessionId) {
        const s = sessions.get(sessionId);
        if (s) s.revokedAt = new Date();
      },
      async revokeAllForUser(userId) {
        for (const s of sessions.values()) {
          if (s.userId === userId && !s.revokedAt) {
            s.revokedAt = new Date();
          }
        }
      }
    },
    aiCredentials: {
      async getByUser(userId, provider = "gemini") {
        return creds.get(`${userId}:${provider}`) ?? null;
      },
      async upsert(input) {
        const provider = input.provider ?? "gemini";
        const rec: AiCredentialRecord = {
          userId: input.userId,
          provider,
          encryptedKey: input.encryptedKey,
          iv: input.iv,
          authTag: input.authTag,
          keyLast4: input.keyLast4,
          updatedAt: new Date()
        };
        creds.set(`${input.userId}:${provider}`, rec);
        return rec;
      },
      async deleteByUser(userId, provider = "gemini") {
        creds.delete(`${userId}:${provider}`);
      }
    },
    pushTokens: {
      async upsert(input) {
        pushTokensMap.set(`${input.userId}:${input.deviceId}`, input.expoPushToken);
      },
      async listByUser(userId) {
        const out: string[] = [];
        for (const [k, v] of pushTokensMap.entries()) {
          if (k.startsWith(`${userId}:`)) out.push(v);
        }
        return out;
      }
    },
    projects: {
      async create(input) {
        const p: ProjectRecord = {
          id: crypto.randomUUID(),
          userId: input.userId,
          profileId: input.profileId ?? null,
          title: input.title,
          sourceType: input.sourceType,
          sourceUri: input.sourceUri,
          proxyUri: null,
          durationSec: input.durationSec ?? null,
          language: input.language,
          status: input.status,
          expiresAt: input.expiresAt,
          createdAt: new Date()
        };
        projects.set(p.id, p);
        return p;
      },
      async findByIdForUser(projectId, userId) {
        const p = projects.get(projectId);
        return p && p.userId === userId ? p : null;
      },
      async listByUser(userId) {
        const out: ProjectSummary[] = [];
        for (const p of projects.values()) {
          if (p.userId !== userId) continue;
          const pMomentIds = new Set(
            [...moments.values()]
              .filter((m) => m.projectId === p.id)
              .map((m) => m.id)
          );
          const clipCount = [...clips.values()].filter((c) =>
            pMomentIds.has(c.momentId)
          ).length;
          out.push({
            id: p.id,
            title: p.title,
            sourceType: p.sourceType,
            status: p.status,
            durationSec: p.durationSec,
            language: p.language,
            profileId: p.profileId,
            clipCount,
            expiresAt: p.expiresAt.toISOString(),
            remainingHours: Math.max(
              0,
              Math.round(((p.expiresAt.getTime() - Date.now()) / 3_600_000) * 10) /
                10
            ),
            createdAt: p.createdAt.toISOString()
          });
        }
        return out;
      },
      async updateStatusAndSource(projectId, patch) {
        const p = projects.get(projectId);
        if (!p) return null;
        Object.assign(p, patch);
        return p;
      },
      async deleteForUser(projectId, userId) {
        const p = projects.get(projectId);
        if (!p || p.userId !== userId) return false;
        projects.delete(projectId);
        return true;
      }
    },
    consents: {
      async record(input) {
        consents.push(input);
      }
    },
    transcripts: {
      async findByProjectId(projectId) {
        return transcripts.get(projectId) ?? null;
      },
      async upsert(projectId, words, fullText) {
        transcripts.set(projectId, { words: words as never[], fullText });
      }
    },
    moments: {
      async listByProject(projectId) {
        return [...moments.values()].filter((m) => m.projectId === projectId);
      },
      async findByIdForUser(momentId, userId) {
        const m = moments.get(momentId);
        if (!m) return null;
        const p = projects.get(m.projectId);
        return p && p.userId === userId ? m : null;
      },
      async replaceAiMoments(projectId, items: GeminiMoment[]) {
        for (const [id, m] of moments.entries()) {
          if (m.projectId === projectId) moments.delete(id);
        }
        const created: MomentRecord[] = [];
        for (const item of items) {
          const rec: MomentRecord = {
            id: crypto.randomUUID(),
            projectId,
            startSec: item.start_sec,
            endSec: item.end_sec,
            headline: item.headline,
            caption: item.caption,
            hashtags: item.hashtags,
            viralScore: item.viral_score,
            reason: item.reason,
            selected: true
          };
          moments.set(rec.id, rec);
          created.push(rec);
        }
        return created;
      },
      async createManual(input) {
        const rec: MomentRecord = {
          id: crypto.randomUUID(),
          projectId: input.projectId,
          startSec: input.startSec,
          endSec: input.endSec,
          headline: input.headline,
          caption: input.caption ?? "",
          hashtags: input.hashtags ?? [],
          viralScore: 100,
          reason: "Pilihan manual pengguna",
          selected: true
        };
        moments.set(rec.id, rec);
        return rec;
      },
      async update(momentId, patch) {
        const m = moments.get(momentId);
        if (!m) return null;
        Object.assign(m, patch);
        return m;
      }
    },
    clips: {
      async listByProject(projectId) {
        const mIds = new Set(
          [...moments.values()]
            .filter((m) => m.projectId === projectId)
            .map((m) => m.id)
        );
        return [...clips.values()].filter((c) => mIds.has(c.momentId));
      },
      async findByIdForUser(clipId, userId) {
        const c = clips.get(clipId);
        if (!c) return null;
        const m = moments.get(c.momentId);
        if (!m) return null;
        const p = projects.get(m.projectId);
        return p && p.userId === userId ? c : null;
      },
      async create(input) {
        const rec: ClipRecord = {
          id: crypto.randomUUID(),
          momentId: input.momentId,
          styleId: input.styleId,
          framing: input.framing,
          status: "queued",
          outputUri: null,
          durationSec: null,
          expiresAt: input.expiresAt,
          createdAt: new Date()
        };
        clips.set(rec.id, rec);
        return rec;
      },
      async updateStatus(clipId, patch) {
        const c = clips.get(clipId);
        if (c) Object.assign(c, patch);
      }
    },
    jobs: {
      async create(input) {
        const rec: JobRecord = {
          id: crypto.randomUUID(),
          projectId: input.projectId,
          type: input.type,
          status: input.status ?? "queued",
          progress: input.progress ?? 0,
          errorCode: null,
          errorMessage: null,
          attempts: 0,
          payload: input.payload ?? {},
          createdAt: new Date(),
          updatedAt: new Date()
        };
        jobs.set(rec.id, rec);
        return rec;
      },
      async findByIdForUser(jobId, userId) {
        const j = jobs.get(jobId);
        if (!j) return null;
        const p = projects.get(j.projectId);
        return p && p.userId === userId ? j : null;
      },
      async listByProject(projectId) {
        return [...jobs.values()].filter((j) => j.projectId === projectId);
      },
      async countActiveByUser(userId) {
        let count = 0;
        for (const j of jobs.values()) {
          const p = projects.get(j.projectId);
          if (
            p?.userId === userId &&
            (j.status === "queued" || j.status === "active")
          ) {
            count++;
          }
        }
        return count;
      },
      async updateProgress(jobId, patch) {
        const j = jobs.get(jobId);
        if (j) {
          Object.assign(j, patch, { updatedAt: new Date() });
        }
      }
    },
    styles: {
      async listForUser(userId) {
        return [...styles.values()].filter(
          (s) => s.userId === null || s.userId === userId
        );
      },
      async countCustomByUser(userId) {
        return [...styles.values()].filter((s) => s.userId === userId).length;
      },
      async findById(styleId) {
        return styles.get(styleId) ?? null;
      },
      async create(userId, name, config) {
        const rec: StyleRecord = {
          id: crypto.randomUUID(),
          userId,
          name,
          config,
          createdAt: new Date()
        };
        styles.set(rec.id, rec);
        return rec;
      },
      async updateForUser(styleId, userId, patch) {
        const s = styles.get(styleId);
        if (!s || s.userId !== userId) return null;
        if (patch.name) s.name = patch.name;
        if (patch.config) s.config = patch.config;
        return s;
      },
      async deleteForUser(styleId, userId) {
        const s = styles.get(styleId);
        if (!s || s.userId !== userId) return false;
        styles.delete(styleId);
        return true;
      }
    },
    profiles: {
      async listByUser(userId) {
        return [...profiles.values()].filter((p) => p.userId === userId);
      },
      async countByUser(userId) {
        return [...profiles.values()].filter((p) => p.userId === userId).length;
      },
      async findByIdForUser(profileId, userId) {
        const p = profiles.get(profileId);
        return p && p.userId === userId ? p : null;
      },
      async create(input) {
        const rec: AccountProfileRecord = {
          ...input,
          id: crypto.randomUUID(),
          createdAt: new Date(),
          updatedAt: new Date()
        };
        profiles.set(rec.id, rec);
        return rec;
      },
      async updateForUser(profileId, userId, patch) {
        const p = profiles.get(profileId);
        if (!p || p.userId !== userId) return null;
        Object.assign(p, patch, { updatedAt: new Date() });
        return p;
      },
      async deleteForUser(profileId, userId) {
        const p = profiles.get(profileId);
        if (!p || p.userId !== userId) return false;
        profiles.delete(profileId);
        return true;
      }
    },
    briefs: {
      async findByIdForUser(briefId, userId) {
        const b = briefs.get(briefId);
        if (!b) return null;
        const p = projects.get(b.projectId);
        return p && p.userId === userId ? b : null;
      },
      async findLatestByProject(projectId) {
        return (
          [...briefs.values()].find((b) => b.projectId === projectId) ?? null
        );
      },
      async create(input: { projectId: string; rawFileUri: string; rules: BriefRules }) {
        const rec: BriefRecord = {
          id: crypto.randomUUID(),
          projectId: input.projectId,
          rawFileUri: input.rawFileUri,
          rules: input.rules,
          checkResults: [],
          createdAt: new Date()
        };
        briefs.set(rec.id, rec);
        return rec;
      },
      async updateRulesAndResults(briefId, patch) {
        const b = briefs.get(briefId);
        if (!b) return null;
        Object.assign(b, patch);
        return b;
      }
    }
  };
}

export function createTestAppDeps(
  overrides: Partial<AppDeps> = {}
): AppDeps & { enqueued: EnqueueJobPayload[] } {
  const enqueued: EnqueueJobPayload[] = [];
  const repos = overrides.repos ?? createInMemoryRepos();

  const storage: StorageService = overrides.storage ?? {
    async createResumableUploadUrl(input) {
      return {
        uploadUrl: `https://storage.googleapis.com/upload/resumable/${encodeURIComponent(
          input.objectPath
        )}`,
        gcsUri: `gs://cuplikin-media-test/${input.objectPath}`
      };
    },
    async getObjectMetadata() {
      return { exists: true, sizeBytes: 1024 * 1024, contentType: "video/mp4" };
    },
    async getSignedReadUrl(gcsUri) {
      return `https://storage.googleapis.com/signed-read?uri=${encodeURIComponent(
        gcsUri
      )}`;
    },
    async deleteObject() {},
    async deletePrefix() {}
  };

  const drive: DriveService = overrides.drive ?? {
    extractFileId: extractGoogleDriveFileId,
    async validatePublicVideo(driveUrl) {
      const fileId = extractGoogleDriveFileId(driveUrl);
      return {
        fileId,
        name: "podcast-test.mp4",
        mimeType: "video/mp4",
        sizeBytes: 50 * 1024 * 1024
      };
    }
  };

  const geminiKeyValidator: GeminiKeyValidator = overrides.geminiKeyValidator ?? {
    async validateKey(apiKey) {
      if (apiKey.includes("INVALID")) {
        throw new Error("Gemini API Key tidak valid");
      }
    }
  };

  const queue: QueueService = overrides.queue ?? {
    async enqueueAiPipeline(payload) {
      enqueued.push(payload);
    },
    async enqueueVideoRender(payload) {
      enqueued.push(payload);
    },
    async close() {}
  };

  const env = overrides.env ?? {
    ...loadEnv(),
    NODE_ENV: "test"
  };

  return {
    env,
    repos,
    storage,
    drive,
    geminiKeyValidator,
    geminiCopy: overrides.geminiCopy,
    briefAi: overrides.briefAi,
    queue,
    enqueued,
    waOtp: overrides.waOtp,
    googleVerifier: overrides.googleVerifier
  };
}
