import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe("Database initial migration SQL", () => {
  it("defines all core tables and seeds 3 default styles", async () => {
    const sqlPath = path.resolve(
      __dirname,
      "../../../../infra/db/migrations/001_initial_schema.sql"
    );
    const sql = await readFile(sqlPath, "utf8");

    const requiredTables = [
      "users",
      "user_ai_credentials",
      "sessions",
      "styles",
      "account_profiles",
      "projects",
      "transcripts",
      "moments",
      "clips",
      "briefs",
      "consents",
      "jobs"
    ];

    for (const table of requiredTables) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }

    expect(sql).toContain("Karaoke Emas");
    expect(sql).toContain("Satu Kata Besar");
    expect(sql).toContain("Kotak Sorot");

    const ytMigration = await readFile(
      path.resolve(
        __dirname,
        "../../../../infra/db/migrations/003_youtube_analysis_source.sql"
      ),
      "utf8"
    );
    expect(ytMigration).toContain("youtube_analysis");

    const jobPayloadMigration = await readFile(
      path.resolve(
        __dirname,
        "../../../../infra/db/migrations/004_job_payload.sql"
      ),
      "utf8"
    );
    expect(jobPayloadMigration).toContain("payload JSONB");
  });
});
