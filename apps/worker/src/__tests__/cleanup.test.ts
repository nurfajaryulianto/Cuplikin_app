import { describe, expect, it, vi } from "vitest";
import pino from "pino";
import { loadWorkerEnv } from "../config/env.js";
import { runRetentionCleanupJob } from "../pipelines/cleanup.js";

describe("Fase 4 Retention Cleanup Job (48h delete + 6h reminder)", () => {
  it("sends 6h pre-expiry reminder and deletes expired GCS prefixes + DB projects", async () => {
    const deleteFilesMock = vi.fn().mockResolvedValue(undefined);
    const queryMock = vi.fn(async (sql: string) => {
      if (sql.includes("retention_notified_at IS NULL")) {
        return {
          rows: [
            { id: "proj-remind", user_id: "user-1", title: "Podcast Hampir Hapus" }
          ]
        };
      }
      if (sql.includes("FROM push_tokens")) {
        return { rows: [] };
      }
      if (sql.includes("FROM projects WHERE expires_at <= NOW()")) {
        return { rows: [{ id: "proj-expired", user_id: "user-1" }] };
      }
      return { rows: [] };
    });

    const result = await runRetentionCleanupJob({
      pool: { query: queryMock } as unknown as import("pg").Pool,
      storage: {
        bucket: () => ({ deleteFiles: deleteFilesMock })
      } as unknown as import("@google-cloud/storage").Storage,
      env: loadWorkerEnv(),
      logger: pino({ level: "silent" })
    });

    expect(result.remindedCount).toBe(1);
    expect(result.deletedProjectsCount).toBe(1);
    expect(deleteFilesMock).toHaveBeenCalledWith({
      prefix: "users/user-1/projects/proj-expired/",
      force: true
    });
  });
});
