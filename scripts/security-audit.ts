import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "../server/app";
import { loadConfig, type AppConfig } from "../server/config";
import { wrapLocalDatabase, type SyncSqlite } from "../server/db";
import { openRawLocalDatabase } from "../server/db-local";
import type { Mailer, PasswordResetEmail } from "../server/email";
import { hashPasswordResetToken, hashSessionToken, SESSION_COOKIE } from "../server/security";

process.umask(0o077);

const projectRoot = process.cwd();
const tempDir = mkdtempSync(path.join(tmpdir(), "spare-audit-"));
const dbPath = path.join(tempDir, "audit.db");
const db = openRawLocalDatabase(dbPath);
const appDb = wrapLocalDatabase(db as unknown as SyncSqlite);
const deploymentSecret = randomBytes(48).toString("base64url");
const sentResetEmails: PasswordResetEmail[] = [];
let failNextEmail = false;
const mailer: Mailer = {
  async sendPasswordReset(email: PasswordResetEmail): Promise<void> {
    if (failNextEmail) {
      failNextEmail = false;
      throw new Error("Simulated email failure");
    }
    sentResetEmails.push(email);
  },
};

const config: AppConfig = {
  host: "127.0.0.1",
  port: 0,
  databasePath: dbPath,
  databaseUrl: null,
  databaseAuthToken: null,
  sessionSecret: deploymentSecret,
  cookieSecure: true,
  appOrigin: null,
  trustProxy: 0,
  resendApiKey: null,
  emailFrom: null,
  clientDir: path.resolve(projectRoot, "dist/client"),
  isProduction: true,
};

const app = createApp(appDb, config, { mailer });
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address() as AddressInfo;
const baseUrl = `http://127.0.0.1:${address.port}`;
config.appOrigin = baseUrl;

let passed = 0;
const failures: Array<{ name: string; message: string }> = [];

async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    failures.push({ name, message });
    console.log(`FAIL  ${name}\n      ${message}`);
  }
}

interface TestResponse {
  status: number;
  headers: Headers;
  text: string;
  json: any;
  setCookies: string[];
}

interface RequestOptions {
  body?: unknown;
  rawBody?: string;
  cookie?: string;
  headers?: Record<string, string>;
  origin?: string | false;
  requestedWith?: boolean;
  contentType?: string | null;
  method?: string;
}

async function http(
  method: string,
  pathname: string,
  options: RequestOptions = {},
): Promise<TestResponse> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.cookie) headers.Cookie = options.cookie;

  const upperMethod = method.toUpperCase();
  const mutating = !["GET", "HEAD", "OPTIONS"].includes(upperMethod);

  if (options.origin !== false && (options.origin !== undefined || mutating)) {
    headers.Origin = typeof options.origin === "string" ? options.origin : baseUrl;
  }
  if (mutating && options.requestedWith !== false) {
    headers["X-Requested-With"] = "XMLHttpRequest";
  }

  let body: string | undefined;
  if (options.rawBody !== undefined) body = options.rawBody;
  else if (options.body !== undefined) body = JSON.stringify(options.body);

  if (options.contentType !== null) {
    const contentType =
      options.contentType ?? (body !== undefined ? "application/json" : undefined);
    if (contentType) headers["Content-Type"] = contentType;
  }

  const response = await fetch(baseUrl + pathname, {
    method: upperMethod,
    headers,
    body,
    redirect: "manual",
  });
  const text = await response.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  const headerBag = response.headers as Headers & { getSetCookie?: () => string[] };
  return {
    status: response.status,
    headers: response.headers,
    text,
    json,
    setCookies: headerBag.getSetCookie?.() ?? [],
  };
}

interface SessionCookie {
  raw: string;
  cookie: string;
  token: string;
}

function getSessionCookie(response: TestResponse): SessionCookie | null {
  const raw = response.setCookies.find((item) => item.startsWith(`${SESSION_COOKIE}=`));
  if (!raw) return null;
  const pair = raw.split(";")[0] ?? "";
  return { raw, cookie: pair, token: pair.slice(SESSION_COOKIE.length + 1) };
}

function requireSessionCookie(response: TestResponse, label: string): SessionCookie {
  const session = getSessionCookie(response);
  assert.ok(session, `${label}: expected a session cookie`);
  return session;
}

function clearRateLimits(): void {
  db.prepare("DELETE FROM rate_limits").run();
}

function randomPassword(): string {
  return `Aa1!${randomBytes(12).toString("hex")}`;
}

function randomEmail(prefix = "student"): string {
  return `${prefix}.${randomBytes(5).toString("hex")}@campus.edu`;
}

function randomName(): string {
  return `Test ${randomBytes(3).toString("hex")}`;
}

async function registerUser(
  name: string,
  email: string,
  password: string,
): Promise<TestResponse> {
  return http("POST", "/api/auth/register", { body: { name, email, password } });
}

async function loginUser(
  email: string,
  password: string,
  cookie?: string,
): Promise<TestResponse> {
  return http("POST", "/api/auth/login", {
    body: { email, password },
    ...(cookie ? { cookie } : {}),
  });
}

async function requestPasswordReset(email: string): Promise<TestResponse> {
  return http("POST", "/api/auth/password-reset/request", { body: { email } });
}

async function confirmPasswordReset(token: string, password: string): Promise<TestResponse> {
  return http("POST", "/api/auth/password-reset/confirm", { body: { token, password } });
}

function latestResetToken(): string {
  const email = sentResetEmails.at(-1);
  assert.ok(email, "expected a password reset email");
  const url = new URL(email.url);
  assert.equal(url.origin, baseUrl);
  assert.equal(url.pathname, "/reset-password");
  const token = url.searchParams.get("token");
  assert.ok(token, "reset link is missing its token");
  return token;
}

function countUsers(email: string): number {
  const row = db
    .prepare("SELECT COUNT(*) AS count FROM users WHERE lower(email) = lower(?)")
    .get(email) as { count: number };
  return row.count;
}

function countExpenses(userId: string): number {
  const row = db
    .prepare("SELECT COUNT(*) AS count FROM expenses WHERE user_id = ?")
    .get(userId) as { count: number };
  return row.count;
}

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(fullPath));
    else files.push(fullPath);
  }
  return files;
}

function rawRequest(
  method: string,
  pathname: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }> {
  return new Promise((resolve, reject) => {
    const request = httpRequest(
      `${baseUrl}${pathname}`,
      { method, headers },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => {
          resolve({ status: response.statusCode ?? 0, headers: response.headers, body });
        });
      },
    );
    request.on("error", reject);
    request.end();
  });
}

const today = new Date().toISOString().slice(0, 10);
const currentMonth = today.slice(0, 7);
const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const alice = { name: "Alice Auditor", email: randomEmail("alice"), password: randomPassword() };
const bob = { name: "Bob Breaker", email: randomEmail("bob"), password: randomPassword() };

clearRateLimits();
const setupAlice = await registerUser(alice.name, alice.email, alice.password);
assert.equal(setupAlice.status, 201, "setup: Alice registration failed");
const setupBob = await registerUser(bob.name, bob.email, bob.password);
assert.equal(setupBob.status, 201, "setup: Bob registration failed");
const setupAliceLogin = await loginUser(alice.email, alice.password);
assert.equal(setupAliceLogin.status, 200, "setup: Alice login failed");
const setupBobLogin = await loginUser(bob.email, bob.password);
assert.equal(setupBobLogin.status, 200, "setup: Bob login failed");

let cookieA = requireSessionCookie(setupAliceLogin, "Alice login");
let cookieB = requireSessionCookie(setupBobLogin, "Bob login");
const userIdA = setupAliceLogin.json.user.id as string;
const userIdB = setupBobLogin.json.user.id as string;
assert.notEqual(userIdA, userIdB);

try {
  await check("configuration rejects missing, short, and invalid settings", () => {
    assert.throws(() => loadConfig({}, projectRoot));
    assert.throws(() => loadConfig({ SESSION_SECRET: "too-short" }, projectRoot));
    assert.throws(
      () => loadConfig({ SESSION_SECRET: deploymentSecret, APP_ORIGIN: "javascript:alert(1)" }, projectRoot),
    );
    assert.throws(
      () => loadConfig({ SESSION_SECRET: deploymentSecret, PORT: "not-a-port" }, projectRoot),
    );
    assert.throws(
      () => loadConfig({ SESSION_SECRET: deploymentSecret, HOST: "bad host!" }, projectRoot),
    );
    assert.throws(
      () => loadConfig({ SESSION_SECRET: deploymentSecret, NODE_ENV: "production" }, projectRoot),
      "production requires APP_ORIGIN",
    );
    assert.throws(() =>
      loadConfig(
        {
          SESSION_SECRET: deploymentSecret,
          TURSO_DATABASE_URL: "libsql://spare-example.turso.io",
        },
        projectRoot,
      ),
    );
    assert.throws(() =>
      loadConfig({ SESSION_SECRET: deploymentSecret, TURSO_AUTH_TOKEN: "token" }, projectRoot),
    );
    assert.throws(() =>
      loadConfig(
        {
          SESSION_SECRET: deploymentSecret,
          TURSO_DATABASE_URL: "mysql://bad.example/db",
          TURSO_AUTH_TOKEN: "token",
        },
        projectRoot,
      ),
    );
    assert.throws(() =>
      loadConfig({ SESSION_SECRET: deploymentSecret, RESEND_API_KEY: "re_test" }, projectRoot),
    );
    assert.throws(() =>
      loadConfig({ SESSION_SECRET: deploymentSecret, EMAIL_FROM: "Spare <a@b.co>" }, projectRoot),
    );
    assert.throws(() =>
      loadConfig(
        {
          SESSION_SECRET: deploymentSecret,
          RESEND_API_KEY: "re_test",
          EMAIL_FROM: "Spare <a@b.co>\r\nBcc: x@y.co",
        },
        projectRoot,
      ),
    );
    const localOnly = loadConfig({ SESSION_SECRET: deploymentSecret, HOST: "127.0.0.1" }, projectRoot);
    assert.equal(localOnly.host, "127.0.0.1");
    const anyInterface = loadConfig({ SESSION_SECRET: deploymentSecret }, projectRoot);
    assert.equal(anyInterface.host, "0.0.0.0");
    const prod = loadConfig(
      {
        SESSION_SECRET: deploymentSecret,
        NODE_ENV: "production",
        APP_ORIGIN: "https://spare.example.com",
        TURSO_DATABASE_URL: "libsql://spare-example.turso.io",
        TURSO_AUTH_TOKEN: "token",
        RESEND_API_KEY: "re_test",
        EMAIL_FROM: "Spare <noreply@example.com>",
      },
      projectRoot,
    );
    assert.equal(prod.cookieSecure, true);
    assert.equal(prod.port, 3000);
    assert.equal(prod.databaseUrl, "libsql://spare-example.turso.io");
    const dev = loadConfig({ SESSION_SECRET: deploymentSecret, NODE_ENV: "development" }, projectRoot);
    assert.equal(dev.cookieSecure, false);
  });

  await check("security headers are set on HTML and API responses", async () => {
    for (const pathname of ["/", "/app", "/api/health"]) {
      const response = await http("GET", pathname, { origin: false });
      const csp = response.headers.get("content-security-policy") ?? "";
      assert.match(csp, /default-src 'self'/);
      assert.match(csp, /script-src 'self'/);
      assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
      assert.doesNotMatch(csp, /unsafe-eval/);
      assert.match(csp, /object-src 'none'/);
      assert.match(csp, /frame-ancestors 'none'/);
      assert.match(csp, /base-uri 'self'/);
      assert.match(csp, /form-action 'self'/);
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      assert.equal(response.headers.get("x-frame-options"), "DENY");
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      assert.match(response.headers.get("strict-transport-security") ?? "", /max-age=\d{7,}/);
      assert.match(response.headers.get("permissions-policy") ?? "", /camera=\(\)/);
      assert.equal(response.headers.get("x-powered-by"), null);
      assert.equal(response.headers.get("access-control-allow-origin"), null);
      assert.equal(response.headers.get("access-control-allow-credentials"), null);
    }
    const api = await http("GET", "/api/health", { origin: false });
    assert.equal(api.headers.get("cache-control"), "no-store");
    assert.deepEqual(api.json, { ok: true });
  });

  await check("private files, API internals, and path traversal are not served", async () => {
    const moneyPaths = [
      "/.env",
      "/.env.example",
      "/.git/config",
      "/package.json",
      "/package-lock.json",
      "/server/app.ts",
      "/vite.config.ts",
      "/data/spare.db",
      "/assets/does-not-exist.js",
      "/api/unknown-route",
    ];
    for (const pathname of moneyPaths) {
      const response = await http("GET", pathname, { origin: false });
      assert.equal(response.status, 404, `${pathname} should be 404, got ${response.status}`);
      assert.ok(!response.text.includes(deploymentSecret), `${pathname} leaked the session secret`);
      assert.ok(!response.text.includes('"dependencies"'), `${pathname} leaked package metadata`);
      assert.ok(!response.text.includes("password_hash"), `${pathname} leaked schema text`);
      assert.ok(!response.text.includes("SQLITE"), `${pathname} leaked a database error`);
    }
    for (const pathname of [
      "/assets/..%2f..%2fpackage.json",
      "/..%2f..%2f.env",
      "/assets/%2e%2e/%2e%2e/package.json",
      "/static/../../server/app.ts",
    ]) {
      const response = await http("GET", pathname, { origin: false });
      assert.ok(!response.text.includes(deploymentSecret), `${pathname} leaked the session secret`);
      assert.ok(!response.text.includes('"dependencies"'), `${pathname} leaked package metadata`);
      assert.ok(!response.text.includes("createApp"), `${pathname} leaked server source`);
    }
    const unknownApi = await http("GET", "/api/unknown-route", { origin: false });
    assert.match(unknownApi.headers.get("content-type") ?? "", /application\/json/);
  });

  await check("client bundle and source files contain no secrets or server code", () => {
    const clientDir = path.resolve(projectRoot, "dist/client");
    const clientFiles = walk(clientDir);
    assert.ok(clientFiles.some((file) => file.endsWith(".js")), "client JS bundle missing");
    assert.ok(!clientFiles.some((file) => file.endsWith(".map")), "source maps must not ship");
    const combinedClient = clientFiles
      .filter((file) => /\.(js|css|html|svg|json)$/.test(file))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    assert.ok(!combinedClient.includes(deploymentSecret), "deployment secret found in client bundle");
    for (const needle of ["SESSION_SECRET", "DATABASE_PATH", "TURSO_AUTH_TOKEN", "RESEND_API_KEY", "password_hash", "better-sqlite3", "spare_sid", "createApp"]) {
      assert.ok(!combinedClient.includes(needle), `server-only token "${needle}" found in client bundle`);
    }

    const sourceFiles = ["server", "src", "shared"]
      .flatMap((dir) => walk(path.resolve(projectRoot, dir)))
      .filter((file) => /\.(ts|tsx|css)$/.test(file));
    for (const file of sourceFiles) {
      const text = readFileSync(file, "utf8");
      assert.ok(!text.includes(deploymentSecret), `deployment secret found in ${file}`);
      assert.doesNotMatch(
        text,
        /(SESSION_SECRET|DATABASE_URL|API_KEY|API_SECRET|PRIVATE_KEY|ACCESS_TOKEN)\s*[:=]\s*["'][A-Za-z0-9+/=_-]{16,}["']/,
        `possible hardcoded credential in ${file}`,
      );
    }
    assert.equal(statSync(path.resolve(projectRoot, "dist/client/index.html")).isFile(), true);
    assert.match(readFileSync(path.resolve(projectRoot, ".gitignore"), "utf8"), /^\.env$/m);
    const envExample = readFileSync(path.resolve(projectRoot, ".env.example"), "utf8");
    assert.match(envExample, /^SESSION_SECRET=\s*$/m);
    assert.match(envExample, /^RESEND_API_KEY=\s*$/m);
    assert.match(envExample, /^TURSO_AUTH_TOKEN=\s*$/m);
  });

  await check("session cookie is HttpOnly, Secure, SameSite=Lax, host-only, and expiring", async () => {
    clearRateLimits();
    const response = await loginUser(alice.email, alice.password);
    assert.equal(response.status, 200);
    const session = requireSessionCookie(response, "cookie flags");
    const attributes = session.raw.split(";").map((part) => part.trim().toLowerCase());
    assert.ok(attributes.includes("httponly"), "missing HttpOnly");
    assert.ok(attributes.includes("secure"), "missing Secure");
    assert.ok(attributes.includes("samesite=lax"), "missing SameSite=Lax");
    assert.ok(attributes.includes("path=/"), "missing Path=/");
    assert.ok(attributes.some((part) => part.startsWith("expires=")), "missing Expires");
    assert.ok(!attributes.some((part) => part.startsWith("domain=")), "cookie must be host-only");
    assert.ok(session.token.length >= 43, "session token is too short");
    assert.ok(!response.text.includes(alice.password), "login response echoed the password");
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);

    const me = await http("GET", "/api/auth/me", { cookie: session.cookie, origin: false });
    assert.equal(me.status, 200);
    assert.equal(me.json.user.email, alice.email);
    assert.ok(!me.text.includes("password"), "me response leaked password data");
    assert.deepEqual(Object.keys(me.json.user).sort(), [
      "currency",
      "email",
      "id",
      "monthlyBudgetCents",
      "name",
    ]);
  });

  await check("server stores only a SHA-256 hash of each session token", () => {
    const token = cookieA.token;
    const expectedHash = hashSessionToken(token);
    const stored = db
      .prepare("SELECT token_hash FROM sessions WHERE token_hash = ?")
      .get(expectedHash) as { token_hash: string } | undefined;
    assert.ok(stored, "hashed token row missing");
    assert.match(stored.token_hash, /^[0-9a-f]{64}$/);
    assert.notEqual(stored.token_hash, token);
    const rawTokenRow = db
      .prepare("SELECT COUNT(*) AS count FROM sessions WHERE token_hash = ?")
      .get(token) as { count: number };
    assert.equal(rawTokenRow.count, 0, "raw session token must not be stored");
  });

  await check("passwords use salted scrypt hashes and are never stored or returned in plaintext", async () => {
    clearRateLimits();
    const charlieEmail = randomEmail("charlie");
    const charlie = await registerUser("Charlie Check", charlieEmail, alice.password);
    assert.equal(charlie.status, 201);
    const aliceRow = db
      .prepare("SELECT password_hash FROM users WHERE email = ?")
      .get(alice.email) as { password_hash: string };
    const charlieRow = db
      .prepare("SELECT password_hash FROM users WHERE email = ?")
      .get(charlieEmail) as { password_hash: string };
    for (const hash of [aliceRow.password_hash, charlieRow.password_hash]) {
      assert.match(hash, /^scrypt\$32768\$8\$1\$[A-Za-z0-9_-]{22,}\$[A-Za-z0-9_-]{80,}$/);
      assert.ok(!hash.includes(alice.password), "plaintext password found in hash");
    }
    assert.notEqual(aliceRow.password_hash, charlieRow.password_hash, "hashes must be salted");
    const login = await loginUser(charlieEmail, alice.password);
    assert.equal(login.status, 200);
    assert.ok(!login.text.includes(alice.password), "login response leaked password");
    assert.ok(!login.text.includes("scrypt"), "login response leaked hash");
  });

  await check("registration validates input, rejects mass assignment, and enforces JSON limits", async () => {
    clearRateLimits();
    const badCases: Array<{ label: string; body: unknown }> = [
      { label: "short password", body: { name: "A", email: randomEmail(), password: "short" } },
      { label: "invalid email", body: { name: "A", email: "not-an-email", password: randomPassword() } },
      { label: "missing name", body: { email: randomEmail(), password: randomPassword() } },
      { label: "overlong name", body: { name: "A".repeat(61), email: randomEmail(), password: randomPassword() } },
      { label: "overlong email", body: { name: "A", email: `${"a".repeat(250)}@x.co`, password: randomPassword() } },
      { label: "admin mass assignment", body: { name: "A", email: randomEmail(), password: randomPassword(), admin: true } },
      { label: "role mass assignment", body: { name: "A", email: randomEmail(), password: randomPassword(), role: "admin" } },
      { label: "repeated-character password", body: { name: "A", email: randomEmail(), password: "aaaaaaaaaaaa" } },
      { label: "number instead of string", body: { name: "A", email: randomEmail(), password: 123456789012 } },
    ];
    for (const item of badCases) {
      const response = await http("POST", "/api/auth/register", { body: item.body });
      assert.equal(response.status, 400, `${item.label}: expected 400, got ${response.status}`);
      assert.equal(getSessionCookie(response), null, `${item.label}: must not create a session`);
    }

    const arrayBody = await http("POST", "/api/auth/register", { body: [] });
    assert.equal(arrayBody.status, 400, "array body should fail validation");

    const oversized = await http("POST", "/api/auth/register", {
      rawBody: JSON.stringify({ name: "A", email: randomEmail(), password: "x".repeat(40_000) }),
    });
    assert.equal(oversized.status, 413, "oversized body should return 413");

    const malformed = await http("POST", "/api/auth/register", { rawBody: '{"name":' });
    assert.equal(malformed.status, 400, "malformed JSON should return 400");
    assert.ok(!malformed.text.includes("SyntaxError"), "JSON error leaked internals");

    const textPlain = await http("POST", "/api/auth/register", {
      body: { name: "A", email: randomEmail(), password: randomPassword() },
      contentType: "text/plain",
    });
    assert.equal(textPlain.status, 415, "text/plain JSON should be rejected with 415");

    const formEncoded = await http("POST", "/api/auth/register", {
      rawBody: "name=A&email=a%40b.co&password=abcdefghijkl",
      contentType: "application/x-www-form-urlencoded",
    });
    assert.equal(formEncoded.status, 415, "form-encoded bodies should be rejected");

    const noCsrf = await http("POST", "/api/auth/register", {
      body: { name: "A", email: randomEmail(), password: randomPassword() },
      requestedWith: false,
    });
    assert.equal(noCsrf.status, 403, "missing CSRF header should be rejected");
  });

  await check("registration does not reveal whether an email already exists", async () => {
    clearRateLimits();
    const before = countUsers(alice.email);
    const existing = await registerUser("Someone Else", alice.email.toUpperCase(), randomPassword());
    assert.equal(existing.status, 201);
    assert.deepEqual(existing.json, { ok: true });
    assert.equal(getSessionCookie(existing), null, "existing-email registration must not sign in");
    assert.equal(countUsers(alice.email), before, "existing account must not be duplicated or changed");

    const freshEmail = randomEmail("fresh");
    const freshPassword = randomPassword();
    const fresh = await registerUser("Fresh Face", freshEmail, freshPassword);
    assert.equal(fresh.status, 201);
    assert.deepEqual(fresh.json, existing.json, "new and existing registrations should look identical");
    assert.deepEqual(fresh.setCookies, existing.setCookies);

    const updateAttempt = await loginUser(alice.email, "Wrong-Password-12345!");
    assert.equal(updateAttempt.status, 401, "registration must not overwrite the existing password");
    const originalLogin = await loginUser(alice.email, alice.password);
    assert.equal(originalLogin.status, 200, "original password should still work");
    const freshLogin = await loginUser(freshEmail, freshPassword);
    assert.equal(freshLogin.status, 200);
  });

  await check("emails normalize case and whitespace without duplicate accounts", async () => {
    clearRateLimits();
    const response = await loginUser(`  ${alice.email.toUpperCase()}  `, alice.password);
    assert.equal(response.status, 200, "case-insensitive login should work");
    const before = countUsers(alice.email);
    const duplicate = await registerUser("Alice Clone", `  ${alice.email.toLowerCase()}  `, randomPassword());
    assert.equal(duplicate.status, 201);
    assert.equal(countUsers(alice.email), before, "email uniqueness must be case-insensitive");
    clearRateLimits();
  });

  await check("login failures are generic and resist SQL and NoSQL injection payloads", async () => {
    clearRateLimits();
    const wrongPassword = await loginUser(alice.email, "Definitely-Wrong-Pass-123");
    const unknownEmail = await loginUser(randomEmail("ghost"), "Definitely-Wrong-Pass-123");
    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownEmail.status, 401);
    assert.deepEqual(wrongPassword.json, unknownEmail.json, "login errors should be indistinguishable");

    const sqlPassword = await loginUser(alice.email, "' OR '1'='1' --");
    assert.equal(sqlPassword.status, 401, "SQL injection in password must fail");
    const injectionEmail = await http("POST", "/api/auth/login", {
      body: { email: "alice@campus.edu' OR 1=1 --", password: "anything-goes" },
    });
    assert.ok([400, 401].includes(injectionEmail.status), "injection-shaped email must not authenticate");
    assert.equal(getSessionCookie(injectionEmail), null);
    const objectEmail = await http("POST", "/api/auth/login", {
      body: { email: { $ne: null }, password: { $ne: null } },
    });
    assert.equal(objectEmail.status, 400, "object-based NoSQL injection should be rejected");
    clearRateLimits();
  });

  await check("login rate limiting blocks brute force and cannot be bypassed with X-Forwarded-For", async () => {
    clearRateLimits();
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const response = await loginUser(bob.email, `Wrong-Password-${attempt}-xyz!`);
      statuses.push(response.status);
    }
    assert.deepEqual(statuses, [401, 401, 401, 401, 401, 401, 401, 401]);
    const blocked = await loginUser(bob.email, "Wrong-Password-9-xyz!");
    assert.equal(blocked.status, 429, "ninth attempt should be rate limited");
    assert.ok(Number(blocked.headers.get("retry-after")) > 0, "Retry-After header missing");

    const spoofed = await http("POST", "/api/auth/login", {
      body: { email: bob.email, password: bob.password },
      headers: { "X-Forwarded-For": "203.0.113.77" },
    });
    assert.equal(spoofed.status, 429, "X-Forwarded-For must not bypass the limit when no proxy is trusted");

    const correctButBlocked = await loginUser(bob.email, bob.password);
    assert.equal(correctButBlocked.status, 429, "limit should apply even to the correct password");

    clearRateLimits();
    const afterReset = await loginUser(bob.email, bob.password);
    assert.equal(afterReset.status, 200, "login should work again after the window is cleared");
    clearRateLimits();
  });

  await check("IP-wide login limit caps password checks across many emails", async () => {
    clearRateLimits();
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const response = await loginUser(randomEmail("nobody"), `Wrong-Password-${attempt}-xyz!`);
      statuses.push(response.status);
    }
    assert.ok(statuses.every((status) => status === 401), "first 30 attempts should be 401");
    const thirtyFirst = await loginUser(randomEmail("nobody"), "Wrong-Password-31-xyz!");
    assert.equal(thirtyFirst.status, 429, "31st attempt should hit the IP-wide limit");
    clearRateLimits();
  });

  await check("registration rate limiting blocks account-farming and ignores spoofed forwarding headers", async () => {
    clearRateLimits();
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const response = await registerUser(randomName(), randomEmail("farm"), randomPassword());
      statuses.push(response.status);
    }
    assert.deepEqual(statuses, [201, 201, 201, 201, 201, 201]);
    const seventh = await registerUser(randomName(), randomEmail("farm"), randomPassword());
    assert.equal(seventh.status, 429, "seventh registration should be rate limited");
    assert.ok(Number(seventh.headers.get("retry-after")) > 0);
    const spoofed = await http("POST", "/api/auth/register", {
      body: { name: randomName(), email: randomEmail("farm"), password: randomPassword() },
      headers: { "X-Forwarded-For": "198.51.100.42" },
    });
    assert.equal(spoofed.status, 429, "X-Forwarded-For must not bypass registration limits");
    clearRateLimits();
  });

  await check("login CSRF requires the custom header and a matching Origin", async () => {
    clearRateLimits();
    const credentials = { email: alice.email, password: alice.password };
    const noHeader = await http("POST", "/api/auth/login", { body: credentials, requestedWith: false });
    assert.equal(noHeader.status, 403);
    assert.equal(getSessionCookie(noHeader), null);

    const evilOrigin = await http("POST", "/api/auth/login", {
      body: credentials,
      origin: "https://evil.example",
    });
    assert.equal(evilOrigin.status, 403);
    assert.equal(getSessionCookie(evilOrigin), null);

    const nullOrigin = await http("POST", "/api/auth/login", { body: credentials, origin: "null" });
    assert.equal(nullOrigin.status, 403);

    const wrongContentType = await http("POST", "/api/auth/login", {
      body: credentials,
      contentType: "application/x-www-form-urlencoded",
    });
    assert.equal(wrongContentType.status, 415);

    const valid = await loginUser(alice.email, alice.password);
    assert.equal(valid.status, 200);
    assert.ok(getSessionCookie(valid));
    clearRateLimits();
  });

  await check("state-changing API calls reject missing headers, bad origins, and preflights", async () => {
    const beforeCount = countExpenses(userIdA);
    const payload = {
      amount: "9.99",
      description: "CSRF probe",
      category: "food",
      spentOn: today,
    };

    const missingHeader = await http("POST", "/api/expenses", {
      body: payload,
      cookie: cookieA.cookie,
      requestedWith: false,
    });
    assert.equal(missingHeader.status, 403);

    const evilOrigin = await http("POST", "/api/expenses", {
      body: payload,
      cookie: cookieA.cookie,
      origin: "https://evil.example",
    });
    assert.equal(evilOrigin.status, 403);

    const wrongOrigin = await http("POST", "/api/expenses", {
      body: payload,
      cookie: cookieA.cookie,
      origin: "http://127.0.0.1:1",
    });
    assert.equal(wrongOrigin.status, 403);

    const wrongContentType = await http("POST", "/api/expenses", {
      body: payload,
      cookie: cookieA.cookie,
      contentType: "text/plain",
    });
    assert.equal(wrongContentType.status, 415);

    assert.equal(countExpenses(userIdA), beforeCount, "blocked CSRF attempts must not create data");

    const preflight = await http("OPTIONS", "/api/expenses", {
      origin: "https://evil.example",
      headers: { "Access-Control-Request-Method": "POST" },
    });
    assert.equal(preflight.headers.get("access-control-allow-origin"), null);
    assert.equal(preflight.headers.get("access-control-allow-credentials"), null);
    assert.equal(preflight.status, 405);

    const trace = await rawRequest("TRACE", "/api/expenses");
    assert.equal(trace.status, 405);
  });

  await check("protected routes reject anonymous requests and return no-store errors", async () => {
    const checks: Array<[string, string, RequestOptions?]> = [
      ["GET", "/api/expenses"],
      ["POST", "/api/expenses", { body: { amount: "1.00", description: "x", category: "food", spentOn: today } }],
      ["PATCH", `/api/expenses/${randomUUID()}`, { body: { amount: "2.00" } }],
      ["DELETE", `/api/expenses/${randomUUID()}`],
      ["PATCH", "/api/settings", { body: { name: "No Auth" } }],
    ];
    for (const [method, pathname, extra] of checks) {
      const response = await http(method, pathname, extra ?? {});
      assert.equal(response.status, 401, `${method} ${pathname} should require auth`);
      assert.match(response.headers.get("cache-control") ?? "", /no-store/);
      assert.ok(!/SQLITE|stack|at\s+\w+\s+\(/i.test(response.text), "error leaked internals");
    }
    const me = await http("GET", "/api/auth/me", { origin: false });
    assert.equal(me.status, 200);
    assert.deepEqual(me.json, { user: null });
  });

  await check("expense records are isolated between users (IDOR and ID enumeration)", async () => {
    const uniqueA = randomBytes(4).toString("hex");
    const uniqueB = randomBytes(4).toString("hex");
    const aliceDescription = `Alice private ${uniqueA}`;
    const createA = await http("POST", "/api/expenses", {
      body: {
        amount: "12.34",
        description: aliceDescription,
        category: "food",
        spentOn: today,
      },
      cookie: cookieA.cookie,
    });
    assert.equal(createA.status, 201);
    const expenseA = createA.json.expense;

    const createB = await http("POST", "/api/expenses", {
      body: {
        amount: "5.00",
        description: `Bob private ${uniqueB}`,
        category: "transport",
        spentOn: today,
      },
      cookie: cookieB.cookie,
    });
    assert.equal(createB.status, 201);
    const expenseB = createB.json.expense;

    const bobList = await http("GET", `/api/expenses?month=${currentMonth}`, {
      cookie: cookieB.cookie,
      origin: false,
    });
    assert.equal(bobList.status, 200);
    assert.ok(!bobList.json.expenses.some((item: any) => item.id === expenseA.id), "Bob listed Alice's expense");
    assert.ok(!bobList.text.includes(aliceDescription), "Bob's list disclosed Alice's description");
    assert.ok(!bobList.text.includes(uniqueA), "Bob's list disclosed Alice's private marker");
    assert.ok(bobList.json.expenses.some((item: any) => item.id === expenseB.id));

    const aliceList = await http("GET", `/api/expenses?month=${currentMonth}`, {
      cookie: cookieA.cookie,
      origin: false,
    });
    assert.ok(aliceList.json.expenses.some((item: any) => item.id === expenseA.id));
    assert.ok(!aliceList.json.expenses.some((item: any) => item.id === expenseB.id));

    const bobPatch = await http("PATCH", `/api/expenses/${expenseA.id}`, {
      body: { amount: "0.02", description: "Hijacked" },
      cookie: cookieB.cookie,
    });
    assert.equal(bobPatch.status, 404, "Bob must not edit Alice's expense");

    const bobDelete = await http("DELETE", `/api/expenses/${expenseA.id}`, {
      cookie: cookieB.cookie,
    });
    assert.equal(bobDelete.status, 404, "Bob must not delete Alice's expense");

    const bobMissing = await http("PATCH", `/api/expenses/${randomUUID()}`, {
      body: { amount: "3.00" },
      cookie: cookieB.cookie,
    });
    assert.equal(bobMissing.status, 404, "unknown IDs should return 404");

    const aliceAfter = await http("GET", `/api/expenses?month=${currentMonth}`, {
      cookie: cookieA.cookie,
      origin: false,
    });
    const stillThere = aliceAfter.json.expenses.find((item: any) => item.id === expenseA.id);
    assert.ok(stillThere, "Alice's expense disappeared after Bob's attack");
    assert.equal(stillThere.amountCents, 1234);
    assert.equal(stillThere.description, aliceDescription);
  });

  await check("mass assignment cannot change ownership, identity, email, or privileges", async () => {
    const before = await http("GET", `/api/expenses?month=${currentMonth}`, {
      cookie: cookieA.cookie,
      origin: false,
    });
    const target = before.json.expenses.find((item: any) => item.description.startsWith("Alice private"));
    assert.ok(target, "fixture expense missing");
    const beforeCount = countExpenses(userIdA);

    const createWithOwner = await http("POST", "/api/expenses", {
      body: {
        amount: "4.00",
        description: "Ownership probe",
        category: "food",
        spentOn: today,
        userId: userIdB,
      },
      cookie: cookieA.cookie,
    });
    assert.equal(createWithOwner.status, 400);
    assert.equal(countExpenses(userIdA), beforeCount);

    const patchWithOwner = await http("PATCH", `/api/expenses/${target.id}`, {
      body: { amount: "4.00", userId: userIdB, id: randomUUID() },
      cookie: cookieA.cookie,
    });
    assert.equal(patchWithOwner.status, 400);
    const unchanged = db
      .prepare("SELECT user_id, amount_cents FROM expenses WHERE id = ?")
      .get(target.id) as { user_id: string; amount_cents: number };
    assert.equal(unchanged.user_id, userIdA);
    assert.equal(unchanged.amount_cents, target.amountCents);

    const settingsAdmin = await http("PATCH", "/api/settings", {
      body: { name: "Alice Auditor", isAdmin: true },
      cookie: cookieA.cookie,
    });
    assert.equal(settingsAdmin.status, 400);

    const settingsEmail = await http("PATCH", "/api/settings", {
      body: { email: "attacker@campus.edu", userId: userIdB },
      cookie: cookieA.cookie,
    });
    assert.equal(settingsEmail.status, 400);

    const row = db
      .prepare("SELECT email, name FROM users WHERE id = ?")
      .get(userIdA) as { email: string; name: string };
    assert.equal(row.email, alice.email);
    assert.equal(row.name, alice.name);
  });

  await check("prototype pollution payloads are rejected without mutating objects", async () => {
    const explicit = await http("POST", "/api/expenses", {
      rawBody: `{"amount":"5.00","description":"Proto probe","category":"food","spentOn":"${today}","__proto__":{"polluted":"yes"}}`,
      cookie: cookieA.cookie,
    });
    assert.equal(explicit.status, 400, "__proto__ must be rejected by strict validation");
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
    assert.equal(Object.prototype.hasOwnProperty.call(Object.prototype, "polluted"), false);

    const constructorPollution = await http("PATCH", "/api/settings", {
      rawBody: `{"name":"Alice Auditor","constructor":{"prototype":{"isAdmin":true}}}`,
      cookie: cookieA.cookie,
    });
    assert.equal(constructorPollution.status, 400);
    assert.equal(({} as Record<string, unknown>).isAdmin, undefined);
  });

  await check("expense and settings validation blocks bad amounts, dates, categories, and queries", async () => {
    const badExpenses: Array<{ label: string; body: unknown }> = [
      { label: "zero amount", body: { amount: "0", description: "x", category: "food", spentOn: today } },
      { label: "zero decimal", body: { amount: "0.00", description: "x", category: "food", spentOn: today } },
      { label: "negative amount", body: { amount: "-5.00", description: "x", category: "food", spentOn: today } },
      { label: "three decimals", body: { amount: "1.234", description: "x", category: "food", spentOn: today } },
      { label: "scientific notation", body: { amount: "1e3", description: "x", category: "food", spentOn: today } },
      { label: "numeric amount", body: { amount: 12.5, description: "x", category: "food", spentOn: today } },
      { label: "currency symbol in amount", body: { amount: "$12", description: "x", category: "food", spentOn: today } },
      { label: "above maximum", body: { amount: "1000000.01", description: "x", category: "food", spentOn: today } },
      { label: "NaN amount", body: { amount: "NaN", description: "x", category: "food", spentOn: today } },
      { label: "blank description", body: { amount: "5.00", description: "   ", category: "food", spentOn: today } },
      { label: "overlong description", body: { amount: "5.00", description: "x".repeat(81), category: "food", spentOn: today } },
      { label: "control characters", body: { amount: "5.00", description: "bad\u0000text", category: "food", spentOn: today } },
      { label: "unknown category", body: { amount: "5.00", description: "x", category: "bogus", spentOn: today } },
      { label: "proto category", body: { amount: "5.00", description: "x", category: "__proto__", spentOn: today } },
      { label: "impossible date", body: { amount: "5.00", description: "x", category: "food", spentOn: "2026-02-30" } },
      { label: "ancient date", body: { amount: "5.00", description: "x", category: "food", spentOn: "1999-12-31" } },
      { label: "future date", body: { amount: "5.00", description: "x", category: "food", spentOn: "2999-01-01" } },
      { label: "bad date format", body: { amount: "5.00", description: "x", category: "food", spentOn: "12/19/2026" } },
      { label: "extra field", body: { amount: "5.00", description: "x", category: "food", spentOn: today, note: "extra" } },
    ];
    const beforeCount = countExpenses(userIdA);
    for (const item of badExpenses) {
      const response = await http("POST", "/api/expenses", { body: item.body, cookie: cookieA.cookie });
      assert.equal(response.status, 400, `${item.label}: expected 400, got ${response.status}`);
    }
    assert.equal(countExpenses(userIdA), beforeCount, "invalid expenses must not be stored");

    const badQueries = [
      `/api/expenses?month=2026-13`,
      `/api/expenses?month=not-a-month`,
      `/api/expenses?month=${currentMonth}&month=${currentMonth}`,
      `/api/expenses?month=${currentMonth}&extra=1`,
      `/api/expenses?month=${encodeURIComponent(`${currentMonth}' OR '1'='1`)}`,
    ];
    for (const query of badQueries) {
      const response = await http("GET", query, { cookie: cookieA.cookie, origin: false });
      assert.equal(response.status, 400, `${query} should return 400`);
    }

    const list = await http("GET", `/api/expenses?month=${currentMonth}`, {
      cookie: cookieA.cookie,
      origin: false,
    });
    const target = list.json.expenses.find((item: any) => item.description.startsWith("Alice private"));
    assert.ok(target);

    const emptyPatch = await http("PATCH", `/api/expenses/${target.id}`, {
      body: {},
      cookie: cookieA.cookie,
    });
    assert.equal(emptyPatch.status, 400);

    const unknownPatch = await http("PATCH", `/api/expenses/${target.id}`, {
      body: { note: "nope" },
      cookie: cookieA.cookie,
    });
    assert.equal(unknownPatch.status, 400);

    for (const badId of ["not-a-uuid", "' OR 1=1 --", "%00", "..%2f..%2fetc%2fpasswd"]) {
      const response = await http("DELETE", `/api/expenses/${badId}`, { cookie: cookieA.cookie });
      assert.equal(response.status, 404, `DELETE with id ${badId} should return 404`);
    }

    const badSettings: Array<{ label: string; body: unknown }> = [
      { label: "blank name", body: { name: "   " } },
      { label: "overlong name", body: { name: "N".repeat(61) } },
      { label: "zero budget", body: { monthlyBudget: "0" } },
      { label: "negative budget", body: { monthlyBudget: "-50" } },
      { label: "non-numeric budget", body: { monthlyBudget: "lots" } },
      { label: "unsupported currency", body: { currency: "XYZ" } },
      { label: "empty settings", body: {} },
    ];
    for (const item of badSettings) {
      const response = await http("PATCH", "/api/settings", { body: item.body, cookie: cookieA.cookie });
      assert.equal(response.status, 400, `${item.label}: expected 400, got ${response.status}`);
    }

    const validSettings = await http("PATCH", "/api/settings", {
      body: { currency: "EUR", monthlyBudget: "500.50" },
      cookie: cookieA.cookie,
    });
    assert.equal(validSettings.status, 200);
    assert.equal(validSettings.json.user.currency, "EUR");
    assert.equal(validSettings.json.user.monthlyBudgetCents, 50050);
    const restore = await http("PATCH", "/api/settings", {
      body: { currency: "USD", monthlyBudget: null },
      cookie: cookieA.cookie,
    });
    assert.equal(restore.status, 200);
    assert.equal(restore.json.user.monthlyBudgetCents, null);
  });

  await check("SQL injection payloads are stored literally and never alter the database", async () => {
    const payload = `x'); DELETE FROM expenses; -- ${randomBytes(2).toString("hex")}`;
    const beforeCount = countExpenses(userIdA);
    const created = await http("POST", "/api/expenses", {
      body: { amount: "3.33", description: payload, category: "other", spentOn: today },
      cookie: cookieA.cookie,
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.expense.description, payload);
    assert.equal(countExpenses(userIdA), beforeCount + 1, "expense count should increase by exactly one");

    const list = await http("GET", `/api/expenses?month=${currentMonth}`, {
      cookie: cookieA.cookie,
      origin: false,
    });
    assert.equal(list.status, 200);
    assert.ok(list.json.expenses.some((item: any) => item.description === payload));
    const tableCheck = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'expenses'")
      .get() as { name: string } | undefined;
    assert.equal(tableCheck?.name, "expenses", "expenses table must still exist");
  });

  await check("stored XSS payloads are escaped in JSON responses", async () => {
    const payload = `<img src=x onerror="alert(1)"><script>alert(2)</script>`;
    const created = await http("POST", "/api/expenses", {
      body: { amount: "1.11", description: payload, category: "other", spentOn: today },
      cookie: cookieA.cookie,
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.expense.description, payload, "payload should round-trip as plain text");
    assert.ok(!created.text.includes("<img"), "raw JSON response must not contain unescaped HTML");
    assert.ok(created.text.includes("\\u003c"), "JSON should escape angle brackets");
    assert.match(created.headers.get("content-type") ?? "", /application\/json/);

    const list = await http("GET", `/api/expenses?month=${currentMonth}`, {
      cookie: cookieA.cookie,
      origin: false,
    });
    assert.ok(!list.text.includes("<img"), "expense list must not contain unescaped HTML");
    assert.ok(list.text.includes("\\u003c"), "expense list JSON should escape angle brackets");
    assert.equal(
      list.json.expenses.find((item: any) => item.id === created.json.expense.id).description,
      payload,
    );
  });

  await check("logout is CSRF-protected and revokes the session on success", async () => {
    clearRateLimits();
    const logoutLogin = await loginUser(bob.email, bob.password);
    assert.equal(logoutLogin.status, 200);
    const logoutCookie = requireSessionCookie(logoutLogin, "logout fixture");

    const csrfLogout = await http("POST", "/api/auth/logout", {
      body: {},
      cookie: logoutCookie.cookie,
      requestedWith: false,
    });
    assert.equal(csrfLogout.status, 403);
    const afterCsrf = await http("GET", "/api/expenses?month=2026-01", {
      cookie: logoutCookie.cookie,
      origin: false,
    });
    assert.equal(afterCsrf.status, 200, "blocked logout must not end the session");

    const evilLogout = await http("POST", "/api/auth/logout", {
      body: {},
      cookie: logoutCookie.cookie,
      origin: "https://evil.example",
    });
    assert.equal(evilLogout.status, 403);

    const logout = await http("POST", "/api/auth/logout", {
      body: {},
      cookie: logoutCookie.cookie,
    });
    assert.equal(logout.status, 204);
    const clearing = logout.setCookies.find((item) => item.startsWith(`${SESSION_COOKIE}=`));
    assert.ok(clearing, "logout should clear the cookie");
    assert.match(clearing, /Expires=Thu, 01 Jan 1970 00:00:00 GMT/i);

    const replay = await http("GET", "/api/expenses?month=2026-01", {
      cookie: logoutCookie.cookie,
      origin: false,
    });
    assert.equal(replay.status, 401, "logged-out session token must be rejected");
    const me = await http("GET", "/api/auth/me", { cookie: logoutCookie.cookie, origin: false });
    assert.deepEqual(me.json, { user: null });

    const mainSessionStillWorks = await http("GET", "/api/expenses?month=2026-01", {
      cookie: cookieB.cookie,
      origin: false,
    });
    assert.equal(mainSessionStillWorks.status, 200, "other sessions should not be affected");
  });

  await check("session rotation and fixation defenses replace the session token", async () => {
    clearRateLimits();
    const relogin = await loginUser(bob.email, bob.password, cookieB.cookie);
    assert.equal(relogin.status, 200);
    const rotated = requireSessionCookie(relogin, "rotated login");
    assert.notEqual(rotated.token, cookieB.token, "login must issue a new token");
    const oldSession = await http("GET", "/api/expenses?month=2026-01", {
      cookie: cookieB.cookie,
      origin: false,
    });
    assert.equal(oldSession.status, 401, "previous session token should be invalidated on login");
    cookieB = rotated;

    const chosenToken = `attacker-chosen-${"A".repeat(32)}`;
    const fixationLogin = await loginUser(bob.email, bob.password, `${SESSION_COOKIE}=${chosenToken}`);
    assert.equal(fixationLogin.status, 200);
    const fixed = requireSessionCookie(fixationLogin, "fixation login");
    assert.notEqual(fixed.token, chosenToken, "server must not adopt an attacker-chosen token");
    const chosenAttempt = await http("GET", "/api/expenses?month=2026-01", {
      cookie: `${SESSION_COOKIE}=${chosenToken}`,
      origin: false,
    });
    assert.equal(chosenAttempt.status, 401);

    const stillWorks = await http("GET", "/api/expenses?month=2026-01", {
      cookie: cookieB.cookie,
      origin: false,
    });
    assert.equal(stillWorks.status, 200);
    clearRateLimits();
  });

  await check("tampered, random, and oversized session cookies are rejected", async () => {
    const tampered = `${cookieA.token.slice(0, -1)}${cookieA.token.endsWith("A") ? "B" : "A"}`;
    assert.notEqual(tampered, cookieA.token);
    for (const cookie of [
      `${SESSION_COOKIE}=${randomBytes(32).toString("base64url")}`,
      `${SESSION_COOKIE}=${tampered}`,
      `${SESSION_COOKIE}=${"A".repeat(500)}`,
      `${SESSION_COOKIE}=`,
    ]) {
      const response = await http("GET", "/api/expenses?month=2026-01", { cookie, origin: false });
      assert.equal(response.status, 401, "forged cookie must be rejected");
    }
    const me = await http("GET", "/api/auth/me", {
      cookie: `${SESSION_COOKIE}=${"A".repeat(500)}`,
      origin: false,
    });
    assert.deepEqual(me.json, { user: null });
    const bound = me.setCookies.find((item) => item.startsWith(`${SESSION_COOKIE}=`));
    assert.ok(bound && /Expires=Thu, 01 Jan 1970/.test(bound), "invalid cookie should be cleared");

    const real = await http("GET", "/api/expenses?month=2026-01", {
      cookie: cookieA.cookie,
      origin: false,
    });
    assert.equal(real.status, 200, "valid session must remain usable");
  });

  await check("expired sessions are rejected and deleted from the database", async () => {
    clearRateLimits();
    const expiringLogin = await loginUser(alice.email, alice.password);
    assert.equal(expiringLogin.status, 200);
    const expiring = requireSessionCookie(expiringLogin, "expiring session");
    const tokenHash = hashSessionToken(expiring.token);
    db.prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ?").run(1, tokenHash);

    const rejected = await http("GET", "/api/expenses?month=2026-01", {
      cookie: expiring.cookie,
      origin: false,
    });
    assert.equal(rejected.status, 401);
    const row = db
      .prepare("SELECT COUNT(*) AS count FROM sessions WHERE token_hash = ?")
      .get(tokenHash) as { count: number };
    assert.equal(row.count, 0, "expired session should be removed");
    const me = await http("GET", "/api/auth/me", { cookie: expiring.cookie, origin: false });
    assert.deepEqual(me.json, { user: null });
  });

  await check("API errors are generic JSON without stack traces or database details", async () => {
    const malformed = await http("POST", "/api/auth/login", {
      rawBody: '{"email": "broken"',
      cookie: cookieA.cookie,
    });
    assert.equal(malformed.status, 400);
    const missing = await http("GET", "/api/does-not-exist", { origin: false });
    assert.equal(missing.status, 404);
    const unauth = await http("GET", "/api/expenses", { origin: false });
    assert.equal(unauth.status, 401);
    for (const response of [malformed, missing, unauth]) {
      assert.match(response.headers.get("content-type") ?? "", /application\/json/);
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      assert.ok(!/SQLITE|syntaxerror|stack trace|at Object\.|node_modules|server\//i.test(response.text));
    }
    const putUnknown = await http("PUT", "/api/expenses", { cookie: cookieA.cookie, body: {} });
    assert.equal(putUnknown.status, 404);
    assert.equal(putUnknown.headers.get("access-control-allow-origin"), null);
  });

  await check("cache policy protects API responses and HTML while hashing static assets", async () => {
    const api = await http("GET", "/api/expenses?month=2026-01", {
      cookie: cookieA.cookie,
      origin: false,
    });
    assert.equal(api.status, 200);
    assert.equal(api.headers.get("cache-control"), "no-store");
    assert.equal(api.headers.get("pragma"), "no-cache");

    const page = await http("GET", "/app", { origin: false });
    assert.equal(page.status, 200);
    assert.equal(page.headers.get("cache-control"), "no-cache");
    const assetPath = page.text.match(/\/assets\/[A-Za-z0-9._-]+\.js/)?.[0];
    assert.ok(assetPath, "hashed JS asset not found in HTML");
    const asset = await http("GET", assetPath, { origin: false });
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get("cache-control") ?? "", /public, max-age=31536000, immutable/);
  });

  await check("password reset requests look the same for known and unknown emails and store only token hashes", async () => {
    clearRateLimits();
    sentResetEmails.length = 0;

    const known = await requestPasswordReset(alice.email.toUpperCase());
    assert.equal(known.status, 202);
    assert.deepEqual(known.json, { ok: true });
    assert.equal(getSessionCookie(known), null, "reset request must not sign the user in");
    assert.equal(sentResetEmails.length, 1, "known email should send one message");

    const sent = sentResetEmails[0]!;
    assert.equal(sent.to, alice.email);
    assert.equal(sent.name, alice.name);
    const token = latestResetToken();
    assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    assert.ok(!known.text.includes(token), "response must not contain the reset token");
    assert.ok(!sent.url.includes(alice.password), "email must not contain a password");

    const stored = db
      .prepare("SELECT token_hash, expires_at FROM password_resets WHERE user_id = ?")
      .get(userIdA) as { token_hash: string; expires_at: number } | undefined;
    assert.ok(stored, "hashed reset token row missing");
    assert.equal(stored.token_hash, hashPasswordResetToken(token));
    assert.match(stored.token_hash, /^[0-9a-f]{64}$/);
    assert.notEqual(stored.token_hash, token);
    assert.ok(stored.expires_at > Date.now() + 25 * 60 * 1000, "reset token should last about 30 minutes");
    assert.ok(stored.expires_at <= Date.now() + 31 * 60 * 1000);
    const rawRow = db
      .prepare("SELECT COUNT(*) AS count FROM password_resets WHERE token_hash = ?")
      .get(token) as { count: number };
    assert.equal(rawRow.count, 0, "raw reset token must not be stored");

    const unknown = await requestPasswordReset(randomEmail("nobody"));
    assert.equal(unknown.status, 202);
    assert.deepEqual(unknown.json, known.json, "known and unknown emails must return the same body");
    assert.equal(sentResetEmails.length, 1, "unknown email must not send a message");
    clearRateLimits();
  });

  await check("password reset changes the password once, revokes every session, and rejects replay", async () => {
    clearRateLimits();
    sentResetEmails.length = 0;
    const requested = await requestPasswordReset(alice.email);
    assert.equal(requested.status, 202);
    const token = latestResetToken();

    const oldLogin = await loginUser(alice.email, alice.password);
    assert.equal(oldLogin.status, 200, "old password should work before reset confirmation");
    const oldSession = requireSessionCookie(oldLogin, "pre-reset session");

    const shortAttempt = await confirmPasswordReset(token, "short");
    assert.equal(shortAttempt.status, 400, "weak password must be rejected");

    const newPassword = `New!${randomBytes(12).toString("hex")}`;
    const confirmed = await confirmPasswordReset(token, newPassword);
    assert.equal(confirmed.status, 200);
    assert.deepEqual(confirmed.json, { ok: true });
    assert.ok(!confirmed.text.includes(newPassword), "response must not echo the password");
    const clearing = confirmed.setCookies.find((item) => item.startsWith(`${SESSION_COOKIE}=`));
    assert.ok(clearing && /Expires=Thu, 01 Jan 1970/.test(clearing), "reset should clear the session cookie");

    const oldSessionAfter = await http("GET", "/api/expenses?month=2026-01", {
      cookie: oldSession.cookie,
      origin: false,
    });
    assert.equal(oldSessionAfter.status, 401, "pre-reset session must be revoked");
    const originalCookieAfter = await http("GET", "/api/expenses?month=2026-01", {
      cookie: cookieA.cookie,
      origin: false,
    });
    assert.equal(originalCookieAfter.status, 401, "every existing session must be revoked");
    const sessionsLeft = db
      .prepare("SELECT COUNT(*) AS count FROM sessions WHERE user_id = ?")
      .get(userIdA) as { count: number };
    assert.equal(sessionsLeft.count, 0);
    const resetsLeft = db
      .prepare("SELECT COUNT(*) AS count FROM password_resets WHERE user_id = ?")
      .get(userIdA) as { count: number };
    assert.equal(resetsLeft.count, 0, "used reset token must be deleted");

    const oldPasswordLogin = await loginUser(alice.email, alice.password);
    assert.equal(oldPasswordLogin.status, 401, "old password must stop working");
    const newPasswordLogin = await loginUser(alice.email, newPassword);
    assert.equal(newPasswordLogin.status, 200, "new password must work");
    const newSession = requireSessionCookie(newPasswordLogin, "post-reset session");

    const replay = await confirmPasswordReset(token, `${newPassword}-again`);
    assert.equal(replay.status, 400, "a reset token must work only once");
    const stillSignedIn = await http("GET", "/api/auth/me", {
      cookie: newSession.cookie,
      origin: false,
    });
    assert.equal(stillSignedIn.status, 200);
    assert.equal(stillSignedIn.json.user.email, alice.email, "replay must not revoke the new session");
    clearRateLimits();
  });

  await check("expired, invalid, and malformed reset tokens are rejected without changing passwords", async () => {
    clearRateLimits();
    sentResetEmails.length = 0;
    const requested = await requestPasswordReset(bob.email);
    assert.equal(requested.status, 202);
    const token = latestResetToken();
    db.prepare("UPDATE password_resets SET expires_at = 1 WHERE token_hash = ?").run(
      hashPasswordResetToken(token),
    );

    const expired = await confirmPasswordReset(token, randomPassword());
    assert.equal(expired.status, 400);
    assert.match(expired.json.error, /invalid or has expired/i);
    const expiredRow = db
      .prepare("SELECT COUNT(*) AS count FROM password_resets WHERE token_hash = ?")
      .get(hashPasswordResetToken(token)) as { count: number };
    assert.equal(expiredRow.count, 0, "expired token should be deleted");

    const garbage = await confirmPasswordReset("A".repeat(43), randomPassword());
    assert.equal(garbage.status, 400);
    assert.deepEqual(garbage.json, expired.json, "expired and unknown tokens should look the same");

    const shortToken = await http("POST", "/api/auth/password-reset/confirm", {
      body: { token: "short", password: randomPassword() },
    });
    assert.equal(shortToken.status, 400);
    const extraField = await http("POST", "/api/auth/password-reset/confirm", {
      body: { token: "A".repeat(43), password: randomPassword(), admin: true },
    });
    assert.equal(extraField.status, 400);
    const missingToken = await http("POST", "/api/auth/password-reset/confirm", {
      body: { password: randomPassword() },
    });
    assert.equal(missingToken.status, 400);

    const bobStillWorks = await loginUser(bob.email, bob.password);
    assert.equal(bobStillWorks.status, 200, "bob's password must not change from invalid attempts");

    sentResetEmails.length = 0;
    const secondRequest = await requestPasswordReset(bob.email);
    assert.equal(secondRequest.status, 202);
    const secondToken = latestResetToken();
    const bobLocalPart = bob.email.slice(0, bob.email.indexOf("@"));
    const containsEmail = await confirmPasswordReset(secondToken, `${bobLocalPart}-is-my-password`);
    assert.equal(containsEmail.status, 400, "reset must reject a password that contains the email name");
    assert.match(containsEmail.json.fields.password, /email address/i);
    clearRateLimits();
  });

  await check("password reset requests and confirmations are rate limited and keep CSRF checks", async () => {
    clearRateLimits();
    const blockedEmail = randomEmail("limit");
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const response = await requestPasswordReset(blockedEmail);
      assert.equal(response.status, 202, `email attempt ${attempt + 1} should be accepted`);
    }
    const emailLimited = await requestPasswordReset(blockedEmail);
    assert.equal(emailLimited.status, 429, "fifth request for one email should be limited");
    assert.ok(Number(emailLimited.headers.get("retry-after")) > 0);

    clearRateLimits();
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await requestPasswordReset(randomEmail(`ip${attempt}`));
      assert.equal(response.status, 202, `IP attempt ${attempt + 1} should be accepted`);
    }
    const ipLimited = await requestPasswordReset(randomEmail("iplast"));
    assert.equal(ipLimited.status, 429, "eleventh reset request from one IP should be limited");

    clearRateLimits();
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const response = await confirmPasswordReset("A".repeat(43), randomPassword());
      assert.equal(response.status, 400, `confirm attempt ${attempt + 1} should be rejected as an invalid token`);
    }
    const confirmLimited = await confirmPasswordReset("A".repeat(43), randomPassword());
    assert.equal(confirmLimited.status, 429, "confirm attempts from one IP should be limited");
    clearRateLimits();

    const badEmail = await requestPasswordReset("not-an-email");
    assert.equal(badEmail.status, 400);
    const noCsrf = await http("POST", "/api/auth/password-reset/request", {
      body: { email: bob.email },
      requestedWith: false,
    });
    assert.equal(noCsrf.status, 403);
    const evilOrigin = await http("POST", "/api/auth/password-reset/confirm", {
      body: { token: "A".repeat(43), password: randomPassword() },
      origin: "https://evil.example",
    });
    assert.equal(evilOrigin.status, 403);
  });

  await check("password reset hides email failures, removes the token, and reports missing email setup", async () => {
    clearRateLimits();
    sentResetEmails.length = 0;
    failNextEmail = true;
    const failedSend = await requestPasswordReset(bob.email);
    assert.equal(failedSend.status, 202, "email failure must not reveal that the account exists");
    assert.deepEqual(failedSend.json, { ok: true });
    assert.equal(sentResetEmails.length, 0);
    const leftover = db
      .prepare("SELECT COUNT(*) AS count FROM password_resets WHERE user_id = ?")
      .get(userIdB) as { count: number };
    assert.equal(leftover.count, 0, "failed email delivery must remove the reset token");

    const unavailableServer = createApp(appDb, config, { mailer: null }).listen(0, "127.0.0.1");
    await once(unavailableServer, "listening");
    const unavailablePort = (unavailableServer.address() as AddressInfo).port;
    try {
      const response = await fetch(`http://127.0.0.1:${unavailablePort}/api/auth/password-reset/request`, {
        method: "POST",
        headers: {
          Origin: baseUrl,
          "X-Requested-With": "XMLHttpRequest",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: bob.email }),
      });
      assert.equal(response.status, 503, "missing email setup should return 503");
      const body = await response.json();
      assert.equal(typeof body.error, "string");
    } finally {
      unavailableServer.close();
      unavailableServer.closeAllConnections?.();
    }
    clearRateLimits();
  });

  await check("database files are created with owner-only permissions", () => {
    assert.equal(statSync(dbPath).mode & 0o077, 0, "database file should not be group/world accessible");
  });
} finally {
  server.close();
  server.closeAllConnections?.();
  db.close();
  rmSync(tempDir, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failures.length} failed.`);
if (failures.length > 0) {
  console.log("\nPending failures:");
  for (const failure of failures) console.log(`- ${failure.name}: ${failure.message}`);
  process.exitCode = 1;
}
