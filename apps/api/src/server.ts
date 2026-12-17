import { buildApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { closePool } from "./db/pool.js";

async function start() {
  const env = loadEnv();
  const app = await buildApp();

  const shutdown = async () => {
    await app.close();
    await closePool();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  try {
    await app.listen({ host: env.API_HOST, port: env.API_PORT });
  } catch (err) {
    app.log.error(err, "Gagal menjalankan API server");
    await closePool();
    process.exit(1);
  }
}

void start();
