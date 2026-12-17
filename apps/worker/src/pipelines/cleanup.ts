import type { Storage } from "@google-cloud/storage";
import type { Pool } from "pg";
import type pino from "pino";
import { LIMITS } from "@cuplikin/shared";
import type { WorkerEnv } from "../config/env.js";
import { sendPushNotificationToUser } from "../services/notifications.js";

export interface CleanupDeps {
  pool: Pool;
  storage: Storage;
  env: WorkerEnv;
  logger: pino.Logger;
}

export async function runRetentionCleanupJob(deps: CleanupDeps): Promise<{
  remindedCount: number;
  deletedProjectsCount: number;
}> {
  const { pool, storage, env, logger } = deps;

  // 1. Send 6-hour pre-expiry reminders
  const reminderRes = await pool.query<{
    id: string;
    user_id: string;
    title: string;
  }>(
    `SELECT id, user_id, title
     FROM projects
     WHERE retention_notified_at IS NULL
       AND expires_at > NOW()
       AND expires_at <= NOW() + ($1 || ' hours')::interval`,
    [LIMITS.RETENTION_REMINDER_HOURS_BEFORE]
  );

  let remindedCount = 0;
  for (const row of reminderRes.rows) {
    await sendPushNotificationToUser({
      pool,
      userId: row.user_id,
      title: "Pengingat Retensi 6 Jam",
      body: `Klip proyek "${row.title}" akan dihapus otomatis dalam 6 jam. Segera unduh jika masih diperlukan.`,
      data: { projectId: row.id, type: "retention_reminder" },
      accessToken: env.EXPO_ACCESS_TOKEN || undefined,
      logger
    });
    await pool.query(
      "UPDATE projects SET retention_notified_at = NOW() WHERE id = $1",
      [row.id]
    );
    remindedCount++;
  }

  // 2. Delete expired projects & clips from GCS and Postgres
  const expiredRes = await pool.query<{ id: string; user_id: string }>(
    "SELECT id, user_id FROM projects WHERE expires_at <= NOW()"
  );

  let deletedProjectsCount = 0;
  for (const proj of expiredRes.rows) {
    const prefix = `users/${proj.user_id}/projects/${proj.id}/`;
    await storage
      .bucket(env.GCS_BUCKET_NAME)
      .deleteFiles({ prefix, force: true })
      .catch((err) => {
        logger.warn({ err, projectId: proj.id }, "Gagal hapus objek GCS kedaluwarsa");
      });

    await pool.query("DELETE FROM projects WHERE id = $1", [proj.id]);
    deletedProjectsCount++;
  }

  logger.info(
    { remindedCount, deletedProjectsCount },
    "Cleanup retensi 48 jam selesai"
  );

  return { remindedCount, deletedProjectsCount };
}
