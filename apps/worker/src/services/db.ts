import type { Pool } from "pg";
import type {
  GeminiMoment,
  JobStatus,
  ProjectStatus,
  TranscriptWord
} from "@cuplikin/shared";

export async function updateJobRow(
  pool: Pool,
  jobId: string,
  patch: {
    status?: JobStatus;
    progress?: number;
    errorCode?: string | null;
    errorMessage?: string | null;
    attempts?: number;
  }
): Promise<void> {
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
  await pool.query(`UPDATE jobs SET ${fields.join(", ")} WHERE id = $1`, values);
}

export async function getProjectForWorker(pool: Pool, projectId: string) {
  const res = await pool.query(
    `SELECT p.*, ap.niche AS profile_niche
     FROM projects p
     LEFT JOIN account_profiles ap ON ap.id = p.profile_id
     WHERE p.id = $1 LIMIT 1`,
    [projectId]
  );
  const r = res.rows[0];
  if (!r) return null;
  return {
    id: String(r.id),
    userId: String(r.user_id),
    title: String(r.title),
    sourceType: String(r.source_type),
    sourceUri: r.source_uri ? String(r.source_uri) : null,
    proxyUri: r.proxy_uri ? String(r.proxy_uri) : null,
    durationSec: r.duration_sec !== null ? Number(r.duration_sec) : null,
    language: String(r.language),
    status: String(r.status) as ProjectStatus,
    profileNiche: r.profile_niche ? String(r.profile_niche) : undefined
  };
}

export async function updateProjectForWorker(
  pool: Pool,
  projectId: string,
  patch: {
    status?: ProjectStatus;
    sourceUri?: string;
    proxyUri?: string;
    durationSec?: number;
  }
): Promise<void> {
  const fields: string[] = [];
  const values: unknown[] = [projectId];
  let idx = 2;
  if (patch.status !== undefined) {
    fields.push(`status = $${idx++}`);
    values.push(patch.status);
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
  if (fields.length > 0) {
    await pool.query(
      `UPDATE projects SET ${fields.join(", ")} WHERE id = $1`,
      values
    );
  }
}

export async function getEncryptedUserGeminiKey(pool: Pool, userId: string) {
  const res = await pool.query(
    `SELECT encrypted_key, iv, auth_tag FROM user_ai_credentials
     WHERE user_id = $1 AND provider = 'gemini' LIMIT 1`,
    [userId]
  );
  const r = res.rows[0];
  if (!r) return null;
  return {
    encryptedKey: String(r.encrypted_key),
    iv: String(r.iv),
    authTag: String(r.auth_tag)
  };
}

export async function saveTranscript(
  pool: Pool,
  projectId: string,
  words: TranscriptWord[],
  fullText: string
): Promise<void> {
  await pool.query(
    `INSERT INTO transcripts (project_id, words, full_text)
     VALUES ($1, $2::jsonb, $3)
     ON CONFLICT (project_id)
     DO UPDATE SET words = EXCLUDED.words, full_text = EXCLUDED.full_text`,
    [projectId, JSON.stringify(words), fullText]
  );
}

export async function getTranscript(
  pool: Pool,
  projectId: string
): Promise<{ words: TranscriptWord[]; fullText: string } | null> {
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
}

export async function saveMoments(
  pool: Pool,
  projectId: string,
  items: GeminiMoment[]
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM moments WHERE project_id = $1", [projectId]);
    for (const item of items) {
      await client.query(
        `INSERT INTO moments (project_id, start_sec, end_sec, headline, caption, hashtags, viral_score, reason, selected)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)`,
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
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
