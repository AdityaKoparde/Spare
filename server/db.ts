export type SqlValue = string | number | null;

export interface DbStatement {
  sql: string;
  args?: SqlValue[];
}

export interface Db {
  get<T>(sql: string, args?: SqlValue[]): Promise<T | undefined>;
  all<T>(sql: string, args?: SqlValue[]): Promise<T[]>;
  run(sql: string, args?: SqlValue[]): Promise<{ changes: number }>;
  batch(statements: DbStatement[]): Promise<void>;
  close(): Promise<void>;
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency IN ('USD', 'INR', 'EUR', 'GBP', 'CAD', 'AUD', 'SGD')),
  monthly_budget_cents INTEGER CHECK (monthly_budget_cents IS NULL OR (monthly_budget_cents BETWEEN 1 AND 100000000)),
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);
CREATE INDEX IF NOT EXISTS idx_password_resets_expires ON password_resets(expires_at);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents BETWEEN 1 AND 100000000),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  spent_on TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_expenses_user_date ON expenses(user_id, spent_on DESC);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL CHECK (count >= 0),
  reset_at INTEGER NOT NULL
) STRICT;
`;

export const SCHEMA_STATEMENTS = SCHEMA.split(";")
  .map((statement) => statement.trim())
  .filter(Boolean);

export interface SyncSqliteStatement {
  get(...args: SqlValue[]): unknown;
  all(...args: SqlValue[]): unknown[];
  run(...args: SqlValue[]): { changes: number };
}

export interface SyncSqlite {
  prepare(sql: string): SyncSqliteStatement;
  transaction(fn: (statements: DbStatement[]) => void): (statements: DbStatement[]) => void;
  close(): void;
}

// Local and self-hosted deployments use better-sqlite3. This wrapper gives the same
// async interface as the remote Turso client, so route code has one database contract.
export function wrapLocalDatabase(raw: SyncSqlite): Db {
  return {
    async get<T>(sql: string, args: SqlValue[] = []): Promise<T | undefined> {
      return raw.prepare(sql).get(...args) as T | undefined;
    },
    async all<T>(sql: string, args: SqlValue[] = []): Promise<T[]> {
      return raw.prepare(sql).all(...args) as T[];
    },
    async run(sql: string, args: SqlValue[] = []): Promise<{ changes: number }> {
      const result = raw.prepare(sql).run(...args);
      return { changes: Number(result.changes) };
    },
    async batch(statements: DbStatement[]): Promise<void> {
      const runTransaction = raw.transaction((items: DbStatement[]) => {
        for (const item of items) {
          raw.prepare(item.sql).run(...(item.args ?? []));
        }
      });
      runTransaction(statements);
    },
    async close(): Promise<void> {
      raw.close();
    },
  };
}
