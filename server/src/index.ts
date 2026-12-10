import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createApp } from './app.js';
import { systemClock } from './clock.js';
import { config } from './config.js';
import { SqliteDb } from './db/sqlite.js';
import { createInventory } from './inventory.js';
import { seedIfEmpty } from './seed.js';

if (config.dbPath !== ':memory:') mkdirSync(dirname(config.dbPath), { recursive: true });
const db = new SqliteDb(config.dbPath);
const clock = systemClock;
const inventory = createInventory({ db, clock, holdMs: config.holdMs });

if (await seedIfEmpty(db, clock.now())) {
  console.log('Seeded players and offers (opening times relative to now)');
}

// Sweeper: keeps displayed stock fresh. Correctness does not depend on it,
// because every reserve, webhook and listing releases overdue holds first.
const sweeper = setInterval(() => {
  inventory.expireDue().catch((err) => console.error('sweeper failed', err));
}, config.sweepIntervalMs);
sweeper.unref();

createApp({
  db,
  clock,
  inventory,
  holdMs: config.holdMs,
  webhookUrl: () => config.webhookUrl,
}).listen(config.apiPort, () => {
  console.log(`DropVault server listening on http://localhost:${config.apiPort}`);
});
