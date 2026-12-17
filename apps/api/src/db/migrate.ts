import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getPool, closePool } from "./pool.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function runMigrations(): Promise<string[]> {
  const migrationsDir = path.resolve(__dirname, "../../../../infra/db/migrations");
  const files = (await readdir(migrationsDir))
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const pool = getPool();
  const applied: string[] = [];

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const existing = await pool.query<{ version: string }>(
    "SELECT version FROM schema_migrations"
  );
  const existingSet = new Set(existing.rows.map((r) => r.version));

  for (const file of files) {
    if (existingSet.has(file)) {
      continue;
    }

    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [
        file
      ]);
      await client.query("COMMIT");
      applied.push(file);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  return applied;
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  runMigrations()
    .then((applied) => {
      console.log(
        applied.length > 0
          ? `Migrasi diterapkan: ${applied.join(", ")}`
          : "Semua migrasi sudah up-to-date."
      );
    })
    .catch((err) => {
      console.error("Gagal menjalankan migrasi:", err);
      process.exitCode = 1;
    })
    .finally(() => closePool());
}
