import { DatabaseSync } from 'node:sqlite';
import { SCHEMA } from './schema.js';
import type { Db, SqlValue, Tx } from './types.js';

/**
 * SQLite adapter over the built-in node:sqlite.
 *
 * One connection serves the whole process, and transaction bodies are async
 * (to match a Postgres driver). Two transactions must never interleave on the
 * same connection, so they are queued and run one at a time. On Postgres each
 * transaction would get its own pooled connection instead, and correctness
 * would rest on the conditional UPDATEs in the services, which re-check their
 * WHERE clause after taking the row lock.
 */
export class SqliteDb implements Db {
  private readonly conn: DatabaseSync;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(path = ':memory:') {
    this.conn = new DatabaseSync(path);
    this.conn.exec('PRAGMA foreign_keys = ON');
    if (path !== ':memory:') this.conn.exec('PRAGMA journal_mode = WAL');
    this.conn.exec(SCHEMA);
  }

  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      this.conn.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(this.tx);
        this.conn.exec('COMMIT');
        return result;
      } catch (err) {
        this.conn.exec('ROLLBACK');
        throw err;
      }
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  close(): void {
    this.conn.close();
  }

  private readonly tx: Tx = {
    all: async <T>(sql: string, params: SqlValue[] = []): Promise<T[]> =>
      this.conn.prepare(sql).all(...params) as T[],
  };
}
