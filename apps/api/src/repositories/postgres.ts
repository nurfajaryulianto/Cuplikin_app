import crypto from "node:crypto";
import type { Pool } from "pg";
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
import type {
  AccountProfileRecord,
  AccountProfileRepository,
  AiCredentialRecord,
  AiCredentialRepository,
  AppRepositories,
  BriefRepository,
  ClipRecord,
  ClipRepository,
  ConsentRepository,
  JobRecord,
  JobRepository,
  MomentRecord,
  MomentRepository,
  ProjectRecord,
  ProjectRepository,
  PushTokenRepository,
  SessionRepository,
  StyleRecord,
  StyleRepository,
  TranscriptRepository,
  UserRecord,
  UserRepository
} from "./interfaces.js";

function mapUser(row: Record<string, unknown>): UserRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    email: row.email ? String(row.email) : null,
    phone: row.phone ? String(row.phone) : null,
    passwordHash: row.password_hash ? String(row.password_hash) : null,
    authProvider: String(row.auth_provider),
    deviceId: row.device_id ? String(row.device_id) : null,
    createdAt: new Date(String(row.created_at)),
    deletedAt: row.deleted_at ? new Date(String(row.deleted_at)) : null
  };
}

function mapSourceType(raw: unknown): ProjectSourceType {
  if (raw === "drive") return "drive";
  if (raw === "youtube_analysis") return "youtube_analysis";
  return "upload";
}

function mapProject(row: Record<string, unknown>): ProjectRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    profileId: row.profile_id ? String(row.profile_id) : null,
    title: String(row.title),
    sourceType: mapSourceType(row.source_type),
    sourceUri: row.source_uri ? String(row.source_uri) : null,
    proxyUri: row.proxy_uri ? String(row.proxy_uri) : null,
    durationSec: row.duration_sec !== null ? Number(row.duration_sec) : null,
    language: String(row.language),
    status: String(row.status) as ProjectStatus,
    expiresAt: new Date(String(row.expires_at)),
    createdAt: new Date(String(row.created_at))
  };
}

function mapMoment(row: Record<string, unknown>): MomentRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    startSec: Number(row.start_sec),
    endSec: Number(row.end_sec),
    headline: String(row.headline),
    caption: String(row.caption),
    hashtags: Array.isArray(row.hashtags) ? row.hashtags.map(String) : [],
    viralScore: Number(row.viral_score),
    reason: String(row.reason),
    selected: Boolean(row.selected)
  };
}

function mapClip(row: Record<string, unknown>): ClipRecord {
  return {
    id: String(row.id),
    momentId: String(row.moment_id),
    styleId: row.style_id ? String(row.style_id) : null,
    framing: String(row.framing),
    status: String(row.status),
    outputUri: row.output_uri ? String(row.output_uri) : null,
    durationSec: row.duration_sec !== null ? Number(row.duration_sec) : null,
    expiresAt: new Date(String(row.expires_at)),
    createdAt: new Date(String(row.created_at))
  };
}

function mapJob(row: Record<string, unknown>): JobRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    type: String(row.type) as JobType,
    status: String(row.status) as JobStatus,
    progress: Number(row.progress),
    errorCode: row.error_code ? String(row.error_code) : null,
    errorMessage: row.error_message ? String(row.error_message) : null,
    attempts: Number(row.attempts),
    payload: (row.payload ?? {}) as Record<string, unknown>,
    createdAt: new Date(String(row.created_at)),
    updatedAt: new Date(String(row.updated_at))
  };
}

export function createPostgresRepositories(pool: Pool): AppRepositories {
  const users: UserRepository = {
    async findByEmail(email) {
      const res = await pool.query(
        "SELECT * FROM users WHERE email = $1 AND deleted_at IS NULL LIMIT 1",
        [email.toLowerCase()]
      );
      return res.rows[0] ? mapUser(res.rows[0]) : null;
    },
    async findByPhone(phone) {
      const res = await pool.query(
        "SELECT * FROM users WHERE phone = $1 AND deleted_at IS NULL LIMIT 1",
        [phone]
      );
      return res.rows[0] ? mapUser(res.rows[0]) : null;
    },
    async findById(id) {
      const res = await pool.query(
        "SELECT * FROM users WHERE id = $1 AND deleted_at IS NULL LIMIT 1",
        [id]
      );
      return res.rows[0] ? mapUser(res.rows[0]) : null;
    },
    async create(input) {
      const res = await pool.query(
        `INSERT INTO users (name, email, phone, password_hash, auth_provider, device_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          input.name,
          input.email ? input.email.toLowerCase() : null,
          input.phone ?? null,
          input.passwordHash,
          input.authProvider,
          input.deviceId
        ]
      );
      return mapUser(res.rows[0]);
    },
    async updateDeviceId(userId, deviceId) {
      await pool.query("UPDATE users SET device_id = $2 WHERE id = $1", [
        userId,
        deviceId
      ]);
    },
    async deleteAccount(userId) {
      await pool.query("DELETE FROM users WHERE id = $1", [userId]);
    }
  };

  const sessions: SessionRepository = {
    async create(input) {
      const id = input.id ?? crypto.randomUUID();
      const res = await pool.query(
        `INSERT INTO sessions (id, user_id, refresh_token_hash, device_id, expires_at)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [id, input.userId, input.refreshTokenHash, input.deviceId, input.expiresAt]
      );
      const r = res.rows[0];
      return {
        id: String(r.id),
        userId: String(r.user_id),
        refreshTokenHash: String(r.refresh_token_hash),
        deviceId: String(r.device_id),
        expiresAt: new Date(String(r.expires_at)),
        revokedAt: r.revoked_at ? new Date(String(r.revoked_at)) : null
      };
    },
    async findActiveById(sessionId) {
      const res = await pool.query(
        `SELECT * FROM sessions
         WHERE id = $1 AND revoked_at IS NULL AND expires_at > NOW()
         LIMIT 1`,
        [sessionId]
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        userId: String(r.user_id),
        refreshTokenHash: String(r.refresh_token_hash),
        deviceId: String(r.device_id),
        expiresAt: new Date(String(r.expires_at)),
        revokedAt: r.revoked_at ? new Date(String(r.revoked_at)) : null
      };
    },
    async revokeById(sessionId) {
      await pool.query(
        "UPDATE sessions SET revoked_at = NOW() WHERE id = $1 AND revoked_at IS NULL",
        [sessionId]
      );
    },
    async revokeAllForUser(userId) {
      await pool.query(
        "UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL",
        [userId]
      );
    }
  };

  const aiCredentials: AiCredentialRepository = {
    async getByUser(userId, provider = "gemini") {
      const res = await pool.query(
        "SELECT * FROM user_ai_credentials WHERE user_id = $1 AND provider = $2 LIMIT 1",
        [userId, provider]
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        userId: String(r.user_id),
        provider: String(r.provider),
        encryptedKey: String(r.encrypted_key),
        iv: String(r.iv),
        authTag: String(r.auth_tag),
        keyLast4: String(r.key_last4),
        updatedAt: new Date(String(r.updated_at))
      } satisfies AiCredentialRecord;
    },
    async upsert(input) {
      const provider = input.provider ?? "gemini";
      const res = await pool.query(
        `INSERT INTO user_ai_credentials (user_id, provider, encrypted_key, iv, auth_tag, key_last4, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())
         ON CONFLICT (user_id, provider)
         DO UPDATE SET encrypted_key = EXCLUDED.encrypted_key,
                       iv = EXCLUDED.iv,
                       auth_tag = EXCLUDED.auth_tag,
                       key_last4 = EXCLUDED.key_last4,
                       updated_at = NOW()
         RETURNING *`,
        [
          input.userId,
          provider,
          input.encryptedKey,
          input.iv,
          input.authTag,
          input.keyLast4
        ]
      );
      const r = res.rows[0];
      return {
        userId: String(r.user_id),
        provider: String(r.provider),
        encryptedKey: String(r.encrypted_key),
        iv: String(r.iv),
        authTag: String(r.auth_tag),
        keyLast4: String(r.key_last4),
        updatedAt: new Date(String(r.updated_at))
      };
    },
    async deleteByUser(userId, provider = "gemini") {
      await pool.query(
        "DELETE FROM user_ai_credentials WHERE user_id = $1 AND provider = $2",
        [userId, provider]
      );
    }
  };

  const projects: ProjectRepository = {
    async create(input) {
      const res = await pool.query(
        `INSERT INTO projects (user_id, profile_id, title, source_type, source_uri, duration_sec, language, status, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          input.userId,
          input.profileId ?? null,
          input.title,
          input.sourceType,
          input.sourceUri,
          input.durationSec ?? null,
          input.language,
          input.status,
          input.expiresAt
        ]
      );
      return mapProject(res.rows[0]);
    },
    async findByIdForUser(projectId, userId) {
      const res = await pool.query(
        "SELECT * FROM projects WHERE id = $1 AND user_id = $2 LIMIT 1",
        [projectId, userId]
      );
      return res.rows[0] ? mapProject(res.rows[0]) : null;
    },
    async listByUser(userId) {
      const res = await pool.query(
        `SELECT p.*,
                COALESCE(COUNT(c.id), 0)::int AS clip_count
         FROM projects p
         LEFT JOIN moments m ON m.project_id = p.id
         LEFT JOIN clips c ON c.moment_id = m.id
         WHERE p.user_id = $1
         GROUP BY p.id
         ORDER BY p.created_at DESC`,
        [userId]
      );
      return res.rows.map((r): ProjectSummary => {
        const expiresAt = new Date(String(r.expires_at));
        const remainingHours = Math.max(
          0,
          Math.round(((expiresAt.getTime() - Date.now()) / 3_600_000) * 10) / 10
        );
        return {
          id: String(r.id),
          title: String(r.title),
          sourceType: mapSourceType(r.source_type),
          status: String(r.status) as ProjectStatus,
          durationSec: r.duration_sec !== null ? Number(r.duration_sec) : null,
          language: String(r.language),
          profileId: r.profile_id ? String(r.profile_id) : null,
          clipCount: Number(r.clip_count ?? 0),
          expiresAt: expiresAt.toISOString(),
          remainingHours,
          createdAt: new Date(String(r.created_at)).toISOString()
        };
      });
    },
    async updateStatusAndSource(projectId, patch) {
      const fields: string[] = [];
      const values: unknown[] = [projectId];
      let idx = 2;

      if (patch.status !== undefined) {
        fields.push(`status = $${idx++}`);
        values.push(patch.status);
      }
      if (patch.sourceType !== undefined) {
        fields.push(`source_type = $${idx++}`);
        values.push(patch.sourceType);
      }
      if (patch.sourceUri !== undefined) {
        fields.push(`source_uri = $${idx++}`);
        values.push(patch.sourceUri);
      }
      if (patch.proxyUri !== undefined) {
        fields.push(`proxy_uri = $${idx++}`);
        values.push(patch.proxyUri);
      }
      if (patch.durationSec !== undefined) {
        fields.push(`duration_sec = $${idx++}`);
        values.push(patch.durationSec);
      }
      if (patch.profileId !== undefined) {
        fields.push(`profile_id = $${idx++}`);
        values.push(patch.profileId);
      }

      if (fields.length === 0) {
        const res = await pool.query("SELECT * FROM projects WHERE id = $1", [
          projectId
        ]);
        return res.rows[0] ? mapProject(res.rows[0]) : null;
      }

      const res = await pool.query(
        `UPDATE projects SET ${fields.join(", ")} WHERE id = $1 RETURNING *`,
        values
      );
      return res.rows[0] ? mapProject(res.rows[0]) : null;
    },
    async deleteForUser(projectId, userId) {
      const res = await pool.query(
        "DELETE FROM projects WHERE id = $1 AND user_id = $2",
        [projectId, userId]
      );
      return (res.rowCount ?? 0) > 0;
    }
  };

  const consents: ConsentRepository = {
    async record(input) {
      await pool.query(
        "INSERT INTO consents (user_id, project_id, text_version) VALUES ($1, $2, $3)",
        [input.userId, input.projectId, input.textVersion]
      );
    }
  };

  const transcripts: TranscriptRepository = {
    async findByProjectId(projectId) {
      const res = await pool.query(
        "SELECT words, full_text FROM transcripts WHERE project_id = $1 LIMIT 1",
        [projectId]
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        words: (r.words ?? []) as TranscriptWord[],
        fullText: String(r.full_text ?? "")
      };
    },
    async upsert(projectId, words, fullText) {
      await pool.query(
        `INSERT INTO transcripts (project_id, words, full_text)
         VALUES ($1, $2::jsonb, $3)
         ON CONFLICT (project_id)
         DO UPDATE SET words = EXCLUDED.words, full_text = EXCLUDED.full_text`,
        [projectId, JSON.stringify(words), fullText]
      );
    }
  };

  const moments: MomentRepository = {
    async listByProject(projectId) {
      const res = await pool.query(
        "SELECT * FROM moments WHERE project_id = $1 ORDER BY start_sec ASC",
        [projectId]
      );
      return res.rows.map(mapMoment);
    },
    async findByIdForUser(momentId, userId) {
      const res = await pool.query(
        `SELECT m.* FROM moments m
         JOIN projects p ON p.id = m.project_id
         WHERE m.id = $1 AND p.user_id = $2 LIMIT 1`,
        [momentId, userId]
      );
      return res.rows[0] ? mapMoment(res.rows[0]) : null;
    },
    async replaceAiMoments(projectId, items: GeminiMoment[]) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("DELETE FROM moments WHERE project_id = $1", [projectId]);
        const created: MomentRecord[] = [];
        for (const item of items) {
          const res = await client.query(
            `INSERT INTO moments (project_id, start_sec, end_sec, headline, caption, hashtags, viral_score, reason, selected)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)
             RETURNING *`,
            [
              projectId,
              item.start_sec,
              item.end_sec,
              item.headline,
              item.caption,
              item.hashtags,
              Math.round(item.viral_score),
              item.reason
            ]
          );
          created.push(mapMoment(res.rows[0]));
        }
        await client.query("COMMIT");
        return created;
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    },
    async createManual(input) {
      const res = await pool.query(
        `INSERT INTO moments (project_id, start_sec, end_sec, headline, caption, hashtags, viral_score, reason, selected)
         VALUES ($1, $2, $3, $4, $5, $6, 100, 'Pilihan manual pengguna', TRUE)
         RETURNING *`,
        [
          input.projectId,
          input.startSec,
          input.endSec,
          input.headline,
          input.caption ?? "",
          input.hashtags ?? []
        ]
      );
      return mapMoment(res.rows[0]);
    },
    async update(momentId, patch) {
      const fields: string[] = [];
      const values: unknown[] = [momentId];
      let idx = 2;

      if (patch.startSec !== undefined) {
        fields.push(`start_sec = $${idx++}`);
        values.push(patch.startSec);
      }
      if (patch.endSec !== undefined) {
        fields.push(`end_sec = $${idx++}`);
        values.push(patch.endSec);
      }
      if (patch.headline !== undefined) {
        fields.push(`headline = $${idx++}`);
        values.push(patch.headline);
      }
      if (patch.caption !== undefined) {
        fields.push(`caption = $${idx++}`);
        values.push(patch.caption);
      }
      if (patch.hashtags !== undefined) {
        fields.push(`hashtags = $${idx++}`);
        values.push(patch.hashtags);
      }
      if (patch.selected !== undefined) {
        fields.push(`selected = $${idx++}`);
        values.push(patch.selected);
      }

      if (fields.length === 0) return null;
      const res = await pool.query(
        `UPDATE moments SET ${fields.join(", ")} WHERE id = $1 RETURNING *`,
        values
      );
      return res.rows[0] ? mapMoment(res.rows[0]) : null;
    }
  };

  const clips: ClipRepository = {
    async listByProject(projectId) {
      const res = await pool.query(
        `SELECT c.* FROM clips c
         JOIN moments m ON m.id = c.moment_id
         WHERE m.project_id = $1
         ORDER BY c.created_at DESC`,
        [projectId]
      );
      return res.rows.map(mapClip);
    },
    async findByIdForUser(clipId, userId) {
      const res = await pool.query(
        `SELECT c.* FROM clips c
         JOIN moments m ON m.id = c.moment_id
         JOIN projects p ON p.id = m.project_id
         WHERE c.id = $1 AND p.user_id = $2 LIMIT 1`,
        [clipId, userId]
      );
      return res.rows[0] ? mapClip(res.rows[0]) : null;
    },
    async create(input) {
      const res = await pool.query(
        `INSERT INTO clips (moment_id, style_id, framing, status, expires_at)
         VALUES ($1, $2, $3, 'queued', $4)
         RETURNING *`,
        [input.momentId, input.styleId, input.framing, input.expiresAt]
      );
      return mapClip(res.rows[0]);
    },
    async updateStatus(clipId, patch) {
      const fields: string[] = [];
      const values: unknown[] = [clipId];
      let idx = 2;
      if (patch.status !== undefined) {
        fields.push(`status = $${idx++}`);
        values.push(patch.status);
      }
      if (patch.outputUri !== undefined) {
        fields.push(`output_uri = $${idx++}`);
        values.push(patch.outputUri);
      }
      if (patch.durationSec !== undefined) {
        fields.push(`duration_sec = $${idx++}`);
        values.push(patch.durationSec);
      }
      if (fields.length > 0) {
        await pool.query(
          `UPDATE clips SET ${fields.join(", ")} WHERE id = $1`,
          values
        );
      }
    }
  };

  const jobs: JobRepository = {
    async create(input) {
      const res = await pool.query(
        `INSERT INTO jobs (project_id, type, status, progress, payload)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         RETURNING *`,
        [
          input.projectId,
          input.type,
          input.status ?? "queued",
          input.progress ?? 0,
          JSON.stringify(input.payload ?? {})
        ]
      );
      return mapJob(res.rows[0]);
    },
    async findByIdForUser(jobId, userId) {
      const res = await pool.query(
        `SELECT j.* FROM jobs j
         JOIN projects p ON p.id = j.project_id
         WHERE j.id = $1 AND p.user_id = $2 LIMIT 1`,
        [jobId, userId]
      );
      return res.rows[0] ? mapJob(res.rows[0]) : null;
    },
    async listByProject(projectId) {
      const res = await pool.query(
        "SELECT * FROM jobs WHERE project_id = $1 ORDER BY created_at DESC",
        [projectId]
      );
      return res.rows.map(mapJob);
    },
    async countActiveByUser(userId) {
      const res = await pool.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM jobs j
         JOIN projects p ON p.id = j.project_id
         WHERE p.user_id = $1 AND j.status IN ('queued', 'active')`,
        [userId]
      );
      return res.rows[0]?.cnt ?? 0;
    },
    async updateProgress(jobId, patch) {
      const fields: string[] = ["updated_at = NOW()"];
      const values: unknown[] = [jobId];
      let idx = 2;
      if (patch.status !== undefined) {
        fields.push(`status = $${idx++}`);
        values.push(patch.status);
      }
      if (patch.progress !== undefined) {
        fields.push(`progress = $${idx++}`);
        values.push(patch.progress);
      }
      if (patch.errorCode !== undefined) {
        fields.push(`error_code = $${idx++}`);
        values.push(patch.errorCode);
      }
      if (patch.errorMessage !== undefined) {
        fields.push(`error_message = $${idx++}`);
        values.push(patch.errorMessage);
      }
      if (patch.attempts !== undefined) {
        fields.push(`attempts = $${idx++}`);
        values.push(patch.attempts);
      }
      await pool.query(
        `UPDATE jobs SET ${fields.join(", ")} WHERE id = $1`,
        values
      );
    }
  };

  const styles: StyleRepository = {
    async listForUser(userId) {
      const res = await pool.query(
        "SELECT * FROM styles WHERE user_id IS NULL OR user_id = $1 ORDER BY created_at ASC",
        [userId]
      );
      return res.rows.map((r): StyleRecord => ({
        id: String(r.id),
        userId: r.user_id ? String(r.user_id) : null,
        name: String(r.name),
        config: r.config as StyleConfig,
        createdAt: new Date(String(r.created_at))
      }));
    },
    async countCustomByUser(userId) {
      const res = await pool.query<{ cnt: number }>(
        "SELECT COUNT(*)::int AS cnt FROM styles WHERE user_id = $1",
        [userId]
      );
      return res.rows[0]?.cnt ?? 0;
    },
    async findById(styleId) {
      const res = await pool.query("SELECT * FROM styles WHERE id = $1 LIMIT 1", [
        styleId
      ]);
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        userId: r.user_id ? String(r.user_id) : null,
        name: String(r.name),
        config: r.config as StyleConfig,
        createdAt: new Date(String(r.created_at))
      };
    },
    async create(userId, name, config) {
      const res = await pool.query(
        `INSERT INTO styles (user_id, name, config) VALUES ($1, $2, $3::jsonb) RETURNING *`,
        [userId, name, JSON.stringify(config)]
      );
      const r = res.rows[0];
      return {
        id: String(r.id),
        userId: String(r.user_id),
        name: String(r.name),
        config: r.config as StyleConfig,
        createdAt: new Date(String(r.created_at))
      };
    },
    async updateForUser(styleId, userId, patch) {
      const fields: string[] = [];
      const values: unknown[] = [styleId, userId];
      let idx = 3;
      if (patch.name !== undefined) {
        fields.push(`name = $${idx++}`);
        values.push(patch.name);
      }
      if (patch.config !== undefined) {
        fields.push(`config = $${idx++}::jsonb`);
        values.push(JSON.stringify(patch.config));
      }
      if (fields.length === 0) return null;
      const res = await pool.query(
        `UPDATE styles SET ${fields.join(", ")} WHERE id = $1 AND user_id = $2 RETURNING *`,
        values
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        userId: String(r.user_id),
        name: String(r.name),
        config: r.config as StyleConfig,
        createdAt: new Date(String(r.created_at))
      };
    },
    async deleteForUser(styleId, userId) {
      const res = await pool.query(
        "DELETE FROM styles WHERE id = $1 AND user_id = $2",
        [styleId, userId]
      );
      return (res.rowCount ?? 0) > 0;
    }
  };

  const profiles: AccountProfileRepository = {
    async listByUser(userId) {
      const res = await pool.query(
        "SELECT * FROM account_profiles WHERE user_id = $1 ORDER BY created_at DESC",
        [userId]
      );
      return res.rows.map((r): AccountProfileRecord => ({
        id: String(r.id),
        userId: String(r.user_id),
        name: String(r.name),
        niche: String(r.niche),
        handles: (r.handles ?? {}) as Record<string, string>,
        brandKit: (r.brand_kit ?? {}) as Record<string, unknown>,
        defaultStyleId: r.default_style_id ? String(r.default_style_id) : null,
        defaultHashtags: Array.isArray(r.default_hashtags)
          ? r.default_hashtags.map(String)
          : [],
        createdAt: new Date(String(r.created_at)),
        updatedAt: new Date(String(r.updated_at))
      }));
    },
    async countByUser(userId) {
      const res = await pool.query<{ cnt: number }>(
        "SELECT COUNT(*)::int AS cnt FROM account_profiles WHERE user_id = $1",
        [userId]
      );
      return res.rows[0]?.cnt ?? 0;
    },
    async findByIdForUser(profileId, userId) {
      const res = await pool.query(
        "SELECT * FROM account_profiles WHERE id = $1 AND user_id = $2 LIMIT 1",
        [profileId, userId]
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        userId: String(r.user_id),
        name: String(r.name),
        niche: String(r.niche),
        handles: (r.handles ?? {}) as Record<string, string>,
        brandKit: (r.brand_kit ?? {}) as Record<string, unknown>,
        defaultStyleId: r.default_style_id ? String(r.default_style_id) : null,
        defaultHashtags: Array.isArray(r.default_hashtags)
          ? r.default_hashtags.map(String)
          : [],
        createdAt: new Date(String(r.created_at)),
        updatedAt: new Date(String(r.updated_at))
      };
    },
    async create(input) {
      const res = await pool.query(
        `INSERT INTO account_profiles (user_id, name, niche, handles, brand_kit, default_style_id, default_hashtags)
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7)
         RETURNING *`,
        [
          input.userId,
          input.name,
          input.niche,
          JSON.stringify(input.handles),
          JSON.stringify(input.brandKit),
          input.defaultStyleId,
          input.defaultHashtags
        ]
      );
      const r = res.rows[0];
      return {
        id: String(r.id),
        userId: String(r.user_id),
        name: String(r.name),
        niche: String(r.niche),
        handles: (r.handles ?? {}) as Record<string, string>,
        brandKit: (r.brand_kit ?? {}) as Record<string, unknown>,
        defaultStyleId: r.default_style_id ? String(r.default_style_id) : null,
        defaultHashtags: Array.isArray(r.default_hashtags)
          ? r.default_hashtags.map(String)
          : [],
        createdAt: new Date(String(r.created_at)),
        updatedAt: new Date(String(r.updated_at))
      };
    },
    async updateForUser(profileId, userId, patch) {
      const fields: string[] = ["updated_at = NOW()"];
      const values: unknown[] = [profileId, userId];
      let idx = 3;
      if (patch.name !== undefined) {
        fields.push(`name = $${idx++}`);
        values.push(patch.name);
      }
      if (patch.niche !== undefined) {
        fields.push(`niche = $${idx++}`);
        values.push(patch.niche);
      }
      if (patch.handles !== undefined) {
        fields.push(`handles = $${idx++}::jsonb`);
        values.push(JSON.stringify(patch.handles));
      }
      if (patch.brandKit !== undefined) {
        fields.push(`brand_kit = $${idx++}::jsonb`);
        values.push(JSON.stringify(patch.brandKit));
      }
      if (patch.defaultStyleId !== undefined) {
        fields.push(`default_style_id = $${idx++}`);
        values.push(patch.defaultStyleId);
      }
      if (patch.defaultHashtags !== undefined) {
        fields.push(`default_hashtags = $${idx++}`);
        values.push(patch.defaultHashtags);
      }
      const res = await pool.query(
        `UPDATE account_profiles SET ${fields.join(", ")} WHERE id = $1 AND user_id = $2 RETURNING *`,
        values
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        userId: String(r.user_id),
        name: String(r.name),
        niche: String(r.niche),
        handles: (r.handles ?? {}) as Record<string, string>,
        brandKit: (r.brand_kit ?? {}) as Record<string, unknown>,
        defaultStyleId: r.default_style_id ? String(r.default_style_id) : null,
        defaultHashtags: Array.isArray(r.default_hashtags)
          ? r.default_hashtags.map(String)
          : [],
        createdAt: new Date(String(r.created_at)),
        updatedAt: new Date(String(r.updated_at))
      };
    },
    async deleteForUser(profileId, userId) {
      const res = await pool.query(
        "DELETE FROM account_profiles WHERE id = $1 AND user_id = $2",
        [profileId, userId]
      );
      return (res.rowCount ?? 0) > 0;
    }
  };

  const briefs: BriefRepository = {
    async findByIdForUser(briefId, userId) {
      const res = await pool.query(
        `SELECT b.* FROM briefs b
         JOIN projects p ON p.id = b.project_id
         WHERE b.id = $1 AND p.user_id = $2 LIMIT 1`,
        [briefId, userId]
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        projectId: String(r.project_id),
        rawFileUri: String(r.raw_file_uri),
        rules: r.rules as BriefRules,
        checkResults: (r.check_results ?? []) as unknown[],
        createdAt: new Date(String(r.created_at))
      };
    },
    async findLatestByProject(projectId) {
      const res = await pool.query(
        "SELECT * FROM briefs WHERE project_id = $1 ORDER BY created_at DESC LIMIT 1",
        [projectId]
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        projectId: String(r.project_id),
        rawFileUri: String(r.raw_file_uri),
        rules: r.rules as BriefRules,
        checkResults: (r.check_results ?? []) as unknown[],
        createdAt: new Date(String(r.created_at))
      };
    },
    async create(input) {
      const res = await pool.query(
        `INSERT INTO briefs (project_id, raw_file_uri, rules) VALUES ($1, $2, $3::jsonb) RETURNING *`,
        [input.projectId, input.rawFileUri, JSON.stringify(input.rules)]
      );
      const r = res.rows[0];
      return {
        id: String(r.id),
        projectId: String(r.project_id),
        rawFileUri: String(r.raw_file_uri),
        rules: r.rules as BriefRules,
        checkResults: (r.check_results ?? []) as unknown[],
        createdAt: new Date(String(r.created_at))
      };
    },
    async updateRulesAndResults(briefId, patch) {
      const fields: string[] = [];
      const values: unknown[] = [briefId];
      let idx = 2;
      if (patch.rules !== undefined) {
        fields.push(`rules = $${idx++}::jsonb`);
        values.push(JSON.stringify(patch.rules));
      }
      if (patch.checkResults !== undefined) {
        fields.push(`check_results = $${idx++}::jsonb`);
        values.push(JSON.stringify(patch.checkResults));
      }
      if (fields.length === 0) return null;
      const res = await pool.query(
        `UPDATE briefs SET ${fields.join(", ")} WHERE id = $1 RETURNING *`,
        values
      );
      const r = res.rows[0];
      if (!r) return null;
      return {
        id: String(r.id),
        projectId: String(r.project_id),
        rawFileUri: String(r.raw_file_uri),
        rules: r.rules as BriefRules,
        checkResults: (r.check_results ?? []) as unknown[],
        createdAt: new Date(String(r.created_at))
      };
    }
  };

  const pushTokens: PushTokenRepository = {
    async upsert(input) {
      await pool.query(
        `INSERT INTO push_tokens (user_id, expo_push_token, device_id, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (user_id, device_id)
         DO UPDATE SET expo_push_token = EXCLUDED.expo_push_token,
                       updated_at = NOW()`,
        [input.userId, input.expoPushToken, input.deviceId]
      );
    },
    async listByUser(userId) {
      const res = await pool.query<{ expo_push_token: string }>(
        "SELECT expo_push_token FROM push_tokens WHERE user_id = $1",
        [userId]
      );
      return res.rows.map((r) => r.expo_push_token);
    }
  };

  return {
    users,
    sessions,
    aiCredentials,
    pushTokens,
    projects,
    consents,
    transcripts,
    moments,
    clips,
    jobs,
    styles,
    profiles,
    briefs
  };
}
