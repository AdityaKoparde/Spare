import {
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
  type ScryptOptions,
} from "node:crypto";
import type { Request } from "express";
import type { Db } from "./db.js";

export const SESSION_COOKIE = "spare_sid";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_MAX_MEMORY = 64 * 1024 * 1024;

function scryptAsync(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey);
    });
  });
}

function normalizePassword(password: string): string {
  return password.normalize("NFKC");
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derivedKey = await scryptAsync(normalizePassword(password), salt, SCRYPT_KEY_LENGTH, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAX_MEMORY,
  });

  return [
    "scrypt",
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    salt.toString("base64url"),
    derivedKey.toString("base64url"),
  ].join("$");
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;

  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (
    !Number.isInteger(n) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    n < 16384 ||
    n > 131072 ||
    (n & (n - 1)) !== 0 ||
    r < 1 ||
    r > 16 ||
    p < 1 ||
    p > 4
  ) {
    return false;
  }

  let salt: Buffer;
  let expected: Buffer;
  try {
    salt = Buffer.from(parts[4], "base64url");
    expected = Buffer.from(parts[5], "base64url");
  } catch {
    return false;
  }
  if (salt.length < 16 || expected.length !== SCRYPT_KEY_LENGTH) return false;

  try {
    const derivedKey = await scryptAsync(normalizePassword(password), salt, expected.length, {
      N: n,
      r,
      p,
      maxmem: SCRYPT_MAX_MEMORY,
    });
    return timingSafeEqual(derivedKey, expected);
  } catch {
    return false;
  }
}

let dummyHashPromise: Promise<string> | null = null;

export function getDummyPasswordHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword(randomBytes(32).toString("base64url"));
  }
  return dummyHashPromise;
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createPasswordResetToken(now = Date.now()): {
  token: string;
  tokenHash: string;
  expiresAt: number;
} {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    tokenHash: hashPasswordResetToken(token),
    expiresAt: now + PASSWORD_RESET_TTL_MS,
  };
}

export function hashPasswordResetToken(token: string): string {
  return createHash("sha256").update(`password-reset:${token}`).digest("hex");
}

export interface CreatedSession {
  token: string;
  tokenHash: string;
  expiresAt: number;
}

export async function createSession(db: Db, userId: string, now = Date.now()): Promise<CreatedSession> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  const expiresAt = now + SESSION_TTL_MS;

  await db.run("DELETE FROM sessions WHERE expires_at <= ?", [now]);
  await db.run(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
    [tokenHash, userId, expiresAt, now],
  );

  return { token, tokenHash, expiresAt };
}

export async function deleteSession(db: Db, tokenHash: string): Promise<void> {
  await db.run("DELETE FROM sessions WHERE token_hash = ?", [tokenHash]);
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function rateLimitKey(secret: string, scope: string, identifier: string): string {
  return createHmac("sha256", secret).update(`${scope}\u0000${identifier}`).digest("hex");
}

// One SQL statement keeps the counter atomic on both local SQLite and remote Turso.
export async function consumeRateLimit(
  db: Db,
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): Promise<RateLimitResult> {
  const row = await db.get<{ count: number; reset_at: number }>(
    `INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE
         WHEN rate_limits.reset_at <= ? THEN 1
         ELSE rate_limits.count + 1
       END,
       reset_at = CASE
         WHEN rate_limits.reset_at <= ? THEN excluded.reset_at
         ELSE rate_limits.reset_at
       END
     RETURNING count, reset_at`,
    [key, now + windowMs, now, now],
  );

  if (!row) {
    throw new Error("Rate limit counter did not return a row.");
  }

  const allowed = row.count <= limit;
  const retryAfterSeconds = allowed
    ? 0
    : Math.max(1, Math.ceil((row.reset_at - now) / 1000));
  return {
    allowed,
    remaining: allowed ? Math.max(0, limit - row.count) : 0,
    retryAfterSeconds,
  };
}

export async function clearRateLimits(db: Db, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await db.batch(
    keys.map((key) => ({ sql: "DELETE FROM rate_limits WHERE key = ?", args: [key] })),
  );
}

export function getClientIp(req: Request): string {
  return (req.ip || req.socket.remoteAddress || "unknown").slice(0, 100);
}
