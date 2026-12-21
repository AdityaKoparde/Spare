import dotenv from "dotenv";
import { loadConfig } from "./config.js";
import { wrapLocalDatabase, type Db, type SyncSqlite } from "./db.js";
import { openRawLocalDatabase } from "./db-local.js";
import { openRemoteDatabase } from "./db-remote.js";
import { createApp } from "./app.js";

dotenv.config({ quiet: true });

async function main(): Promise<void> {
  process.umask(0o077);
  const config = loadConfig(process.env);
  const db: Db = config.databaseUrl
    ? await openRemoteDatabase(config.databaseUrl, config.databaseAuthToken ?? "")
    : wrapLocalDatabase(openRawLocalDatabase(config.databasePath) as unknown as SyncSqlite);
  const app = createApp(db, config);

  const server = app.listen(config.port, config.host, () => {
    console.log(`Spare is listening on ${config.host}:${config.port}.`);
  });

  let closing = false;
  const shutdown = (signal: string): void => {
    if (closing) return;
    closing = true;
    console.log(`Received ${signal}. Closing the server.`);
    server.close(() => {
      void db.close().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "The server could not start.");
  process.exit(1);
});
