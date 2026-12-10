/**
 * Driver-neutral database interface. Services only use this, so the SQLite
 * adapter can be replaced by a Postgres (`pg`) adapter without touching them.
 *
 * SQL rules that keep the queries portable between SQLite and Postgres:
 * - positional `?` placeholders (a pg adapter rewrites them to $1, $2, ...)
 * - `RETURNING` to learn what a write touched, never driver row counts
 * - `ON CONFLICT (...) DO NOTHING`, never `INSERT OR IGNORE`
 * - text UUID ids, integer epoch-ms timestamps (BIGINT)
 */
export type SqlValue = string | number | bigint | null;

export interface Tx {
  /** Run a statement and return its rows (use RETURNING for writes). */
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
}

export interface Db {
  /** Run `fn` inside one transaction. Commits on success, rolls back on throw. */
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  close(): void;
}
