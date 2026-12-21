import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import { parseCookie } from "cookie";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import type { AppConfig } from "./config.js";
import type { Db } from "./db.js";
import { createMailer, type Mailer } from "./email.js";
import {
  clearRateLimits,
  consumeRateLimit,
  createPasswordResetToken,
  createSession,
  deleteSession,
  getClientIp,
  getDummyPasswordHash,
  hashPassword,
  hashPasswordResetToken,
  hashSessionToken,
  rateLimitKey,
  SESSION_COOKIE,
  verifyPassword,
} from "./security.js";
import {
  createExpenseSchema,
  expenseIdSchema,
  firstValidationMessage,
  listExpensesQuerySchema,
  loginSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  registerSchema,
  settingsSchema,
  updateExpenseSchema,
} from "./validation.js";
import type { CategoryId } from "../shared/categories.js";
import type { CurrencyCode, Expense, PublicUser } from "../shared/types.js";

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  currency: string;
  monthly_budget_cents: number | null;
  created_at: number;
}

interface ExpenseRow {
  id: string;
  user_id: string;
  amount_cents: number;
  category: string;
  description: string;
  spent_on: string;
  created_at: number;
  updated_at: number;
}

interface AuthContext {
  user: PublicUser;
  tokenHash: string;
}

export interface AppOptions {
  mailer?: Mailer | null;
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const REGISTER_LIMIT = 6;
const REGISTER_WINDOW_MS = 60 * 60 * 1000;
const LOGIN_IP_LIMIT = 30;
const LOGIN_EMAIL_LIMIT = 8;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const RESET_REQUEST_IP_LIMIT = 10;
const RESET_REQUEST_EMAIL_LIMIT = 4;
const RESET_REQUEST_WINDOW_MS = 60 * 60 * 1000;
const RESET_CONFIRM_IP_LIMIT = 20;
const RESET_CONFIRM_WINDOW_MS = 15 * 60 * 1000;
const RESET_UNAVAILABLE_MESSAGE = "Password reset is not available right now. Try again later.";

function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    currency: row.currency as CurrencyCode,
    monthlyBudgetCents: row.monthly_budget_cents,
  };
}

function toExpense(row: ExpenseRow): Expense {
  return {
    id: row.id,
    amountCents: row.amount_cents,
    category: row.category as CategoryId,
    description: row.description,
    spentOn: row.spent_on,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function currentMonthUtc(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 7);
}

function monthRange(month: string): { start: string; endExclusive: string } {
  const [year, monthNumber] = month.split("-").map(Number);
  const nextYear = monthNumber === 12 ? year + 1 : year;
  const nextMonth = monthNumber === 12 ? 1 : monthNumber + 1;
  return {
    start: `${month}-01`,
    endExclusive: `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`,
  };
}

function readSessionCookie(req: Request): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  try {
    const token = parseCookie(header)[SESSION_COOKIE];
    if (!token || token.length < 32 || token.length > 200) return null;
    return token;
  } catch {
    return null;
  }
}

function hasSessionCookie(req: Request): boolean {
  const header = req.headers.cookie;
  if (!header) return false;
  try {
    return Object.prototype.hasOwnProperty.call(parseCookie(header), SESSION_COOKIE);
  } catch {
    return false;
  }
}

async function authenticate(req: Request, db: Db): Promise<AuthContext | null> {
  const token = readSessionCookie(req);
  if (!token) return null;

  const tokenHash = hashSessionToken(token);
  const row = await db.get<UserRow & { session_token_hash: string; session_expires_at: number }>(
    `SELECT u.*, s.token_hash AS session_token_hash, s.expires_at AS session_expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [tokenHash],
  );

  if (!row) return null;

  if (row.session_expires_at <= Date.now()) {
    await deleteSession(db, row.session_token_hash);
    return null;
  }

  return { user: toPublicUser(row), tokenHash: row.session_token_hash };
}

function requireAuth(db: Db) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const auth = await authenticate(req, db);
      if (!auth) {
        res.status(401).json({ error: "Sign in to continue." });
        return;
      }
      res.locals.auth = auth;
      next();
    } catch (error) {
      next(error);
    }
  };
}

function getAuth(res: Response): AuthContext {
  return res.locals.auth as AuthContext;
}

function isUniqueConstraint(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && code.startsWith("SQLITE_CONSTRAINT_UNIQUE");
}

function sendValidationError(res: Response, error: Parameters<typeof firstValidationMessage>[0]): void {
  res.status(400).json(firstValidationMessage(error));
}

function sendTooManyRequests(res: Response, retryAfterSeconds: number): void {
  res.setHeader("Retry-After", String(retryAfterSeconds));
  res.status(429).json({ error: "Too many attempts. Wait a bit, then try again." });
}

export function createApp(db: Db, config: AppConfig, options: AppOptions = {}): express.Express {
  const app = express();
  const sessionSecret = config.sessionSecret;
  const mailer = options.mailer === undefined ? createMailer(config) : options.mailer;

  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy > 0 ? config.trustProxy : false);
  app.set("json escape", true);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          frameSrc: ["'none'"],
          imgSrc: ["'self'", "data:"],
          manifestSrc: ["'self'"],
          mediaSrc: ["'none'"],
          objectSrc: ["'none'"],
          scriptSrc: ["'self'"],
          scriptSrcAttr: ["'none'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          workerSrc: ["'none'"],
          upgradeInsecureRequests: null,
        },
      },
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: "same-origin" },
      crossOriginResourcePolicy: { policy: "same-origin" },
      referrerPolicy: { policy: "no-referrer" },
      strictTransportSecurity: { maxAge: 15552000, includeSubDomains: false },
      xFrameOptions: { action: "deny" },
    }),
  );

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
    );
    next();
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method === "TRACE" || req.method === "TRACK") {
      res.setHeader("Allow", "GET, HEAD, POST, PATCH, DELETE");
      res.status(405).json({ error: "Method not allowed." });
      return;
    }
    next();
  });

  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    // Vercel adds the rewrite route as a query parameter. The API has no such field.
    if (req.query && Object.prototype.hasOwnProperty.call(req.query, "path")) {
      const query = { ...req.query } as Record<string, unknown>;
      delete query.path;
      Object.defineProperty(req, "query", { value: query, configurable: true });
    }

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");

    if (req.method === "OPTIONS") {
      res.setHeader("Allow", "GET, HEAD, POST, PATCH, DELETE");
      res.status(405).json({ error: "Method not allowed." });
      return;
    }

    if (!MUTATING_METHODS.has(req.method)) {
      next();
      return;
    }

    if (req.get("x-requested-with") !== "XMLHttpRequest") {
      res.status(403).json({ error: "This request could not be verified. Refresh and try again." });
      return;
    }

    const origin = req.get("origin");
    if (origin) {
      let allowed = false;
      try {
        const parsed = new URL(origin);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          // Accept APP_ORIGIN and the host the browser is on, so Vercel aliases and
          // preview URLs work. A cross-site request always carries its own origin.
          allowed =
            parsed.host === req.get("host") ||
            (config.appOrigin !== null && parsed.origin === config.appOrigin);
        }
      } catch {
        allowed = false;
      }

      if (!allowed) {
        res.status(403).json({ error: "This request came from an unexpected origin." });
        return;
      }
    }

    if (req.method !== "DELETE" && !req.is("application/json")) {
      res.status(415).json({ error: "Send a JSON request body." });
      return;
    }

    next();
  });

  app.use(express.json({ limit: "32kb", strict: true, type: "application/json" }));

  const setSessionCookie = (res: Response, token: string, expiresAt: number): void => {
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: config.cookieSecure,
      path: "/",
      expires: new Date(expiresAt),
    });
  };

  const clearSessionCookie = (res: Response): void => {
    res.clearCookie(SESSION_COOKIE, {
      httpOnly: true,
      sameSite: "lax",
      secure: config.cookieSecure,
      path: "/",
    });
  };

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post("/api/auth/register", async (req: Request, res: Response) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const ip = getClientIp(req);
    const registerKey = rateLimitKey(sessionSecret, "register:ip", ip);
    const rate = await consumeRateLimit(db, registerKey, REGISTER_LIMIT, REGISTER_WINDOW_MS, Date.now());
    if (!rate.allowed) {
      sendTooManyRequests(res, rate.retryAfterSeconds);
      return;
    }

    const { name, email, password } = parsed.data;
    const localPart = email.slice(0, email.indexOf("@"));
    if (localPart.length >= 4 && password.toLowerCase().includes(localPart)) {
      res.status(400).json({
        error: "Check the highlighted fields and try again.",
        fields: { password: "Do not use your email address in your password." },
      });
      return;
    }

    const existing = await db.get<{ id: string }>("SELECT id FROM users WHERE email = ?", [email]);

    if (existing) {
      // Run the same expensive check as a real registration so the response does not reveal
      // whether an email address already has an account.
      await verifyPassword(password, await getDummyPasswordHash());
      res.status(201).json({ ok: true });
      return;
    }

    const passwordHash = await hashPassword(password);
    try {
      await db.run(
        `INSERT INTO users (id, email, name, password_hash, currency, monthly_budget_cents, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [randomUUID(), email, name, passwordHash, "USD", null, Date.now()],
      );
    } catch (error) {
      if (!isUniqueConstraint(error)) throw error;
      await verifyPassword(password, await getDummyPasswordHash());
    }

    res.status(201).json({ ok: true });
  });

  app.post("/api/auth/login", async (req: Request, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const { email, password } = parsed.data;
    const ip = getClientIp(req);
    const ipKey = rateLimitKey(sessionSecret, "login:ip", ip);
    const emailKey = rateLimitKey(sessionSecret, "login:ip-email", `${ip}\u0000${email}`);

    const ipRate = await consumeRateLimit(db, ipKey, LOGIN_IP_LIMIT, LOGIN_WINDOW_MS, Date.now());
    if (!ipRate.allowed) {
      sendTooManyRequests(res, ipRate.retryAfterSeconds);
      return;
    }

    const emailRate = await consumeRateLimit(db, emailKey, LOGIN_EMAIL_LIMIT, LOGIN_WINDOW_MS, Date.now());
    if (!emailRate.allowed) {
      sendTooManyRequests(res, emailRate.retryAfterSeconds);
      return;
    }

    const user = await db.get<UserRow>("SELECT * FROM users WHERE email = ?", [email]);
    const storedHash = user?.password_hash ?? (await getDummyPasswordHash());
    const passwordMatches = await verifyPassword(password, storedHash);

    if (!user || !passwordMatches) {
      res.status(401).json({ error: "Email or password is incorrect." });
      return;
    }

    await clearRateLimits(db, [ipKey, emailKey]);

    const previousAuth = await authenticate(req, db);
    if (previousAuth) await deleteSession(db, previousAuth.tokenHash);

    const session = await createSession(db, user.id);
    setSessionCookie(res, session.token, session.expiresAt);
    res.json({ user: toPublicUser(user) });
  });

  app.post("/api/auth/password-reset/request", async (req: Request, res: Response) => {
    if (!mailer) {
      res.status(503).json({ error: RESET_UNAVAILABLE_MESSAGE });
      return;
    }

    const resetOrigin = config.appOrigin ?? (config.isProduction ? null : req.get("host") ? `${req.protocol}://${req.get("host")}` : null);
    if (!resetOrigin) {
      res.status(503).json({ error: RESET_UNAVAILABLE_MESSAGE });
      return;
    }

    const parsed = passwordResetRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const { email } = parsed.data;
    const ip = getClientIp(req);
    const ipKey = rateLimitKey(sessionSecret, "reset-request:ip", ip);
    const emailKey = rateLimitKey(sessionSecret, "reset-request:email", email);

    const ipRate = await consumeRateLimit(db, ipKey, RESET_REQUEST_IP_LIMIT, RESET_REQUEST_WINDOW_MS, Date.now());
    if (!ipRate.allowed) {
      sendTooManyRequests(res, ipRate.retryAfterSeconds);
      return;
    }

    const emailRate = await consumeRateLimit(db, emailKey, RESET_REQUEST_EMAIL_LIMIT, RESET_REQUEST_WINDOW_MS, Date.now());
    if (!emailRate.allowed) {
      sendTooManyRequests(res, emailRate.retryAfterSeconds);
      return;
    }

    const user = await db.get<{ id: string; name: string; email: string }>(
      "SELECT id, name, email FROM users WHERE email = ?",
      [email],
    );

    if (user) {
      const reset = createPasswordResetToken();
      const now = Date.now();
      await db.run("DELETE FROM password_resets WHERE expires_at <= ?", [now]);
      await db.batch([
        { sql: "DELETE FROM password_resets WHERE user_id = ?", args: [user.id] },
        {
          sql: "INSERT INTO password_resets (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
          args: [reset.tokenHash, user.id, reset.expiresAt, now],
        },
      ]);

      const resetUrl = `${resetOrigin}/reset-password?token=${encodeURIComponent(reset.token)}`;
      try {
        await mailer.sendPasswordReset({ to: user.email, name: user.name, url: resetUrl });
      } catch (error) {
        console.error(
          "Password reset email could not be sent:",
          error instanceof Error ? error.message : "unknown",
        );
        await db.run("DELETE FROM password_resets WHERE token_hash = ?", [reset.tokenHash]);
      }
    }

    // The same response goes out for known and unknown addresses, and when email delivery fails.
    res.status(202).json({ ok: true });
  });

  app.post("/api/auth/password-reset/confirm", async (req: Request, res: Response) => {
    const parsed = passwordResetConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const ip = getClientIp(req);
    const confirmKey = rateLimitKey(sessionSecret, "reset-confirm:ip", ip);
    const rate = await consumeRateLimit(db, confirmKey, RESET_CONFIRM_IP_LIMIT, RESET_CONFIRM_WINDOW_MS, Date.now());
    if (!rate.allowed) {
      sendTooManyRequests(res, rate.retryAfterSeconds);
      return;
    }

    const { token, password } = parsed.data;
    const tokenHash = hashPasswordResetToken(token);
    const now = Date.now();
    const reset = await db.get<{ user_id: string; expires_at: number; email: string }>(
      `SELECT p.user_id, p.expires_at, u.email
       FROM password_resets p
       JOIN users u ON u.id = p.user_id
       WHERE p.token_hash = ?`,
      [tokenHash],
    );

    if (!reset || reset.expires_at <= now) {
      if (reset) await db.run("DELETE FROM password_resets WHERE token_hash = ?", [tokenHash]);
      res.status(400).json({ error: "This reset link is invalid or has expired. Request a new one." });
      return;
    }

    const localPart = reset.email.slice(0, reset.email.indexOf("@"));
    if (localPart.length >= 4 && password.toLowerCase().includes(localPart)) {
      res.status(400).json({
        error: "Check the highlighted fields and try again.",
        fields: { password: "Do not use your email address in your password." },
      });
      return;
    }

    const passwordHash = await hashPassword(password);
    await db.batch([
      { sql: "UPDATE users SET password_hash = ? WHERE id = ?", args: [passwordHash, reset.user_id] },
      { sql: "DELETE FROM sessions WHERE user_id = ?", args: [reset.user_id] },
      { sql: "DELETE FROM password_resets WHERE user_id = ?", args: [reset.user_id] },
    ]);

    await clearRateLimits(db, [confirmKey]);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.post("/api/auth/logout", async (req: Request, res: Response) => {
    const auth = await authenticate(req, db);
    if (auth) await deleteSession(db, auth.tokenHash);
    clearSessionCookie(res);
    res.status(204).end();
  });

  app.get("/api/auth/me", async (req: Request, res: Response) => {
    const auth = await authenticate(req, db);
    if (!auth) {
      if (hasSessionCookie(req)) clearSessionCookie(res);
      res.json({ user: null });
      return;
    }
    res.json({ user: auth.user });
  });

  app.get("/api/expenses", requireAuth(db), async (req: Request, res: Response) => {
    const parsed = listExpensesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const { user } = getAuth(res);
    const month = parsed.data.month ?? currentMonthUtc();
    const range = monthRange(month);

    const rows = await db.all<ExpenseRow>(
      `SELECT id, user_id, amount_cents, category, description, spent_on, created_at, updated_at
       FROM expenses
       WHERE user_id = ? AND spent_on >= ? AND spent_on < ?
       ORDER BY spent_on DESC, created_at DESC`,
      [user.id, range.start, range.endExclusive],
    );

    res.json({ month, expenses: rows.map(toExpense) });
  });

  app.post("/api/expenses", requireAuth(db), async (req: Request, res: Response) => {
    const parsed = createExpenseSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const { user } = getAuth(res);
    const now = Date.now();
    const row: ExpenseRow = {
      id: randomUUID(),
      user_id: user.id,
      amount_cents: parsed.data.amount,
      category: parsed.data.category,
      description: parsed.data.description,
      spent_on: parsed.data.spentOn,
      created_at: now,
      updated_at: now,
    };

    await db.run(
      `INSERT INTO expenses (id, user_id, amount_cents, category, description, spent_on, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        row.user_id,
        row.amount_cents,
        row.category,
        row.description,
        row.spent_on,
        row.created_at,
        row.updated_at,
      ],
    );

    res.status(201).json({ expense: toExpense(row) });
  });

  app.patch("/api/expenses/:id", requireAuth(db), async (req: Request, res: Response) => {
    const idResult = expenseIdSchema.safeParse(req.params.id);
    if (!idResult.success) {
      res.status(404).json({ error: "Expense not found." });
      return;
    }

    const parsed = updateExpenseSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const { user } = getAuth(res);
    const id = idResult.data;
    const existing = await db.get<ExpenseRow>(
      `SELECT id, user_id, amount_cents, category, description, spent_on, created_at, updated_at
       FROM expenses WHERE id = ? AND user_id = ?`,
      [id, user.id],
    );

    if (!existing) {
      res.status(404).json({ error: "Expense not found." });
      return;
    }

    const updated: ExpenseRow = {
      ...existing,
      amount_cents: parsed.data.amount ?? existing.amount_cents,
      category: parsed.data.category ?? existing.category,
      description: parsed.data.description ?? existing.description,
      spent_on: parsed.data.spentOn ?? existing.spent_on,
      updated_at: Date.now(),
    };

    await db.run(
      `UPDATE expenses
       SET amount_cents = ?, category = ?, description = ?, spent_on = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
      [
        updated.amount_cents,
        updated.category,
        updated.description,
        updated.spent_on,
        updated.updated_at,
        id,
        user.id,
      ],
    );

    res.json({ expense: toExpense(updated) });
  });

  app.delete("/api/expenses/:id", requireAuth(db), async (req: Request, res: Response) => {
    const idResult = expenseIdSchema.safeParse(req.params.id);
    if (!idResult.success) {
      res.status(404).json({ error: "Expense not found." });
      return;
    }

    const { user } = getAuth(res);
    const result = await db.run("DELETE FROM expenses WHERE id = ? AND user_id = ?", [
      idResult.data,
      user.id,
    ]);

    if (result.changes === 0) {
      res.status(404).json({ error: "Expense not found." });
      return;
    }

    res.status(204).end();
  });

  app.patch("/api/settings", requireAuth(db), async (req: Request, res: Response) => {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const { user } = getAuth(res);
    const current = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [user.id]);
    if (!current) {
      clearSessionCookie(res);
      res.status(401).json({ error: "Sign in to continue." });
      return;
    }

    const nextName = parsed.data.name ?? current.name;
    const nextCurrency = parsed.data.currency ?? current.currency;
    const nextBudget =
      parsed.data.monthlyBudget !== undefined
        ? parsed.data.monthlyBudget
        : current.monthly_budget_cents;

    await db.run(
      "UPDATE users SET name = ?, currency = ?, monthly_budget_cents = ? WHERE id = ?",
      [nextName, nextCurrency, nextBudget, user.id],
    );

    res.json({
      user: toPublicUser({
        ...current,
        name: nextName,
        currency: nextCurrency,
        monthly_budget_cents: nextBudget,
      }),
    });
  });

  app.use("/api", (_req: Request, res: Response) => {
    res.status(404).json({ error: "Not found." });
  });

  const clientIndex = path.join(config.clientDir, "index.html");
  if (existsSync(clientIndex)) {
    app.use(
      express.static(config.clientDir, {
        index: false,
        dotfiles: "deny",
        fallthrough: true,
        redirect: false,
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        },
      }),
    );

    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== "GET" && req.method !== "HEAD") {
        next();
        return;
      }
      if (req.path.startsWith("/api")) {
        next();
        return;
      }
      const hasDotSegment = req.path.split("/").some((segment) => segment.startsWith("."));
      if (hasDotSegment || req.path.startsWith("/assets/") || path.extname(req.path)) {
        res.status(404).type("text/plain").send("Not found");
        return;
      }
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(clientIndex);
    });
  }

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "Not found." });
  });

  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    const candidate = error as {
      type?: unknown;
      status?: unknown;
      statusCode?: unknown;
    } | null;
    const status = Number(candidate?.status ?? candidate?.statusCode);
    const type = candidate?.type;

    if (type === "entity.too.large" || status === 413) {
      res.status(413).json({ error: "Request body is too large." });
      return;
    }
    if (type === "entity.parse.failed" || status === 400) {
      res.status(400).json({ error: "Request body must be valid JSON." });
      return;
    }
    if (status === 415 || type === "charset.unsupported") {
      res.status(415).json({ error: "Send a JSON request body." });
      return;
    }
    if (status >= 400 && status < 500) {
      res.status(status).json({ error: "The request could not be processed." });
      return;
    }

    console.error("Unhandled request error:", error instanceof Error ? error.message : "unknown");
    res.status(500).json({ error: "Something went wrong on our side. Try again." });
  });

  return app;
}
