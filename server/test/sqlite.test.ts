import { describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';

// Guards the driver choice: the inventory core depends on RETURNING and
// ON CONFLICT DO NOTHING, which are the Postgres-compatible forms we use.
describe('node:sqlite driver', () => {
  it('supports RETURNING and ON CONFLICT DO NOTHING', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE t (id TEXT PRIMARY KEY, n INTEGER NOT NULL)');

    const inserted = db.prepare('INSERT INTO t (id, n) VALUES (?, ?) RETURNING id').all('a', 1);
    expect(inserted).toHaveLength(1);

    const dup = db
      .prepare('INSERT INTO t (id, n) VALUES (?, ?) ON CONFLICT (id) DO NOTHING RETURNING id')
      .all('a', 2);
    expect(dup).toHaveLength(0);
  });
});
