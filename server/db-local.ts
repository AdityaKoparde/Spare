import Database from "better-sqlite3";
import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
import { SCHEMA } from "./db.js";

export function openRawLocalDatabase(filename: string): Database.Database {
  const isMemory = filename === ":memory:";
  const absolutePath = isMemory ? filename : path.resolve(filename);

  if (!isMemory) {
    mkdirSync(path.dirname(absolutePath), { recursive: true, mode: 0o700 });
  }

  const db = new Database(absolutePath);
  try {
    db.pragma("foreign_keys = ON");
    db.pragma("journal_mode = WAL");
    db.pragma("busy_timeout = 5000");
    db.exec(SCHEMA);

    if (!isMemory) {
      try {
        chmodSync(absolutePath, 0o600);
      } catch {
        // The process may not own the file when a deployment mounts a volume.
      }
    }
  } catch (error) {
    db.close();
    throw error;
  }

  return db;
}
