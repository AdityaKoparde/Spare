import type { IncomingMessage, ServerResponse } from "node:http";
import type express from "express";
import { loadConfig } from "../server/config.js";
import { openRemoteDatabase } from "../server/db-remote.js";
import { createApp } from "../server/app.js";

let appPromise: Promise<express.Express> | null = null;

async function getApp(): Promise<express.Express> {
  if (!appPromise) {
    appPromise = (async () => {
      const config = loadConfig(process.env);
      if (!config.databaseUrl) {
        throw new Error("TURSO_DATABASE_URL is not set. Vercel needs a remote Turso database.");
      }
      const db = await openRemoteDatabase(config.databaseUrl, config.databaseAuthToken ?? "");
      return createApp(db, config);
    })().catch((error: unknown) => {
      appPromise = null;
      throw error;
    });
  }
  return appPromise;
}

// Vercel rewrites /api/:path* to /api and adds its path. Depending on the
// runtime, req.url may be /api?path=<route> or /api/<route>?path=<route>.
// Restore /api/<route> and drop the rewrite parameter so Express route
// handlers only see the query string the browser sent.
function restoreOriginalUrl(req: IncomingMessage): void {
  const raw = req.url ?? "/";
  try {
    const parsed = new URL(raw, "http://internal");
    if (parsed.pathname !== "/api" && !parsed.pathname.startsWith("/api/")) return;
    const capturedPath = parsed.searchParams.get("path");
    if (parsed.pathname === "/api" && capturedPath) {
      parsed.searchParams.delete("path");
      const suffix = capturedPath.split("/").map(encodeURIComponent).join("/");
      req.url = `/api/${suffix}${parsed.search}`;
      return;
    }
    if (parsed.searchParams.has("path")) {
      parsed.searchParams.delete("path");
      req.url = `${parsed.pathname}${parsed.search}`;
    }
  } catch {
    // Leave the request unchanged if its URL cannot be parsed.
  }
}

function sendStartupError(res: ServerResponse): void {
  if (res.headersSent) {
    res.end();
    return;
  }
  res.statusCode = 500;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify({ error: "Something went wrong on our side. Try again." }));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const app = await getApp();
    restoreOriginalUrl(req);
    await new Promise<void>((resolve) => {
      res.once("finish", resolve);
      res.once("close", resolve);
      app(
        req as unknown as Parameters<typeof app>[0],
        res as unknown as Parameters<typeof app>[1],
        (error: unknown) => {
          if (error) {
            console.error("Unhandled Vercel request error:", error instanceof Error ? error.message : "unknown");
            sendStartupError(res);
          }
          resolve();
        },
      );
    });
  } catch (error) {
    console.error("Vercel app startup failed:", error instanceof Error ? error.message : "unknown");
    sendStartupError(res);
  }
}
