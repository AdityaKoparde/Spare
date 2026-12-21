import { createClient, type Row } from "@libsql/client/web";
import {
  SCHEMA_STATEMENTS,
  type Db,
  type DbStatement,
  type SqlValue,
} from "./db.js";

function toPlainObject(row: Row): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    result[key] = typeof value === "bigint" ? Number(value) : value;
  }
  return result;
}

// Vercel Functions do not keep local files. Production on Vercel uses Turso (libSQL)
// over HTTPS, which speaks the same SQL dialect and accepts the same schema.
export async function openRemoteDatabase(url: string, authToken: string): Promise<Db> {
  const client = createClient({ url, authToken });

  for (const statement of SCHEMA_STATEMENTS) {
    await client.execute(statement);
  }

  const execute = async (sql: string, args: SqlValue[] = []) =>
    client.execute({ sql, args });

  return {
    async get<T>(sql: string, args: SqlValue[] = []): Promise<T | undefined> {
      const result = await execute(sql, args);
      const row = result.rows[0];
      return row ? (toPlainObject(row) as T) : undefined;
    },
    async all<T>(sql: string, args: SqlValue[] = []): Promise<T[]> {
      const result = await execute(sql, args);
      return result.rows.map((row) => toPlainObject(row) as T);
    },
    async run(sql: string, args: SqlValue[] = []): Promise<{ changes: number }> {
      const result = await execute(sql, args);
      return { changes: Number(result.rowsAffected) };
    },
    async batch(statements: DbStatement[]): Promise<void> {
      if (statements.length === 0) return;
      await client.batch(
        statements.map((statement) => ({
          sql: statement.sql,
          args: statement.args ?? [],
        })),
        "write",
      );
    },
    async close(): Promise<void> {
      client.close();
    },
  };
}
