import path from "node:path";

export interface AppConfig {
  host: string;
  port: number;
  databasePath: string;
  databaseUrl: string | null;
  databaseAuthToken: string | null;
  sessionSecret: string;
  cookieSecure: boolean;
  appOrigin: string | null;
  trustProxy: number;
  resendApiKey: string | null;
  emailFrom: string | null;
  clientDir: string;
  isProduction: boolean;
}

function parseNonNegativeInt(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === "") return fallback;
  if (!/^\d+$/.test(value.trim())) {
    throw new Error("Expected a non-negative integer in environment configuration.");
  }
  return Number(value);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): AppConfig {
  const sessionSecret = env.SESSION_SECRET ?? "";
  if (sessionSecret.length < 32) {
    throw new Error("SESSION_SECRET must be set to at least 32 characters. See .env.example.");
  }

  const host = env.HOST?.trim() || "0.0.0.0";
  if (!/^[A-Za-z0-9.:_-]+$/.test(host)) {
    throw new Error("HOST must be a hostname or IP address, such as 127.0.0.1 or 0.0.0.0.");
  }

  const port = parseNonNegativeInt(env.PORT, 3000);
  if (port < 1 || port > 65535) {
    throw new Error("PORT must be between 1 and 65535.");
  }

  const trustProxy = parseNonNegativeInt(env.TRUST_PROXY, 0);
  if (trustProxy > 10) {
    throw new Error("TRUST_PROXY is too large.");
  }

  const cookieSecure = env.COOKIE_SECURE === undefined
    ? env.NODE_ENV === "production"
    : env.COOKIE_SECURE.trim().toLowerCase() === "true";

  let appOrigin: string | null = null;
  const rawOrigin = env.APP_ORIGIN?.trim();
  if (rawOrigin) {
    let parsed: URL;
    try {
      parsed = new URL(rawOrigin);
    } catch {
      throw new Error("APP_ORIGIN must be a full origin such as https://spare.example.com.");
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("APP_ORIGIN must use http or https.");
    }
    if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) {
      throw new Error("APP_ORIGIN must contain only the scheme, host, and optional port.");
    }
    appOrigin = parsed.origin;
  }

  if (env.NODE_ENV === "production" && !appOrigin) {
    throw new Error("APP_ORIGIN must be set in production, for example https://spare.example.com.");
  }

  const databasePath = env.DATABASE_PATH?.trim() || "./data/spare.db";

  const rawDatabaseUrl = env.TURSO_DATABASE_URL?.trim() || "";
  let databaseUrl: string | null = null;
  if (rawDatabaseUrl) {
    let parsed: URL;
    try {
      parsed = new URL(rawDatabaseUrl);
    } catch {
      throw new Error("TURSO_DATABASE_URL must be a full URL such as libsql://your-db.turso.io.");
    }
    if (!["libsql:", "https:", "http:"].includes(parsed.protocol)) {
      throw new Error("TURSO_DATABASE_URL must use libsql, https, or http.");
    }
    databaseUrl = rawDatabaseUrl;
  }

  const databaseAuthToken = env.TURSO_AUTH_TOKEN?.trim() || null;
  if (databaseUrl && !databaseAuthToken) {
    throw new Error("TURSO_AUTH_TOKEN is required when TURSO_DATABASE_URL is set.");
  }
  if (!databaseUrl && databaseAuthToken) {
    throw new Error("TURSO_DATABASE_URL is required when TURSO_AUTH_TOKEN is set.");
  }

  const resendApiKey = env.RESEND_API_KEY?.trim() || null;
  const emailFrom = env.EMAIL_FROM?.trim() || null;
  if (resendApiKey && !emailFrom) {
    throw new Error("EMAIL_FROM is required when RESEND_API_KEY is set.");
  }
  if (emailFrom && !resendApiKey) {
    throw new Error("RESEND_API_KEY is required when EMAIL_FROM is set.");
  }
  if (emailFrom && (emailFrom.length > 200 || /[\r\n\u0000-\u001f\u007f]/.test(emailFrom))) {
    throw new Error("EMAIL_FROM must be a single line, such as Spare <noreply@example.com>.");
  }

  return {
    host,
    port,
    databasePath,
    databaseUrl,
    databaseAuthToken,
    sessionSecret,
    cookieSecure,
    appOrigin,
    trustProxy,
    resendApiKey,
    emailFrom,
    clientDir: path.resolve(cwd, "dist/client"),
    isProduction: env.NODE_ENV === "production",
  };
}
