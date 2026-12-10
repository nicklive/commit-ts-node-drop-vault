import { randomUUID } from 'node:crypto';
import { hashPassword } from './auth.js';
import type { Db } from './db/types.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const SEED_PLAYERS = [
  { username: 'alice', password: 'alice-pass', displayName: 'Alice' },
  { username: 'bob', password: 'bob-pass', displayName: 'Bob' },
];

type Category = 'currency_pack' | 'skin' | 'bundle';

interface SeedOffer {
  name: string;
  category: Category;
  priceCents: number;
  stock: number;
  /** Opening time relative to when the database is seeded. */
  opensIn: number;
}

const GAMES: Record<string, SeedOffer[]> = {
  'Starfall Raiders': [
    { name: 'Nebula Credits x500', category: 'currency_pack', priceCents: 499, stock: 200, opensIn: -2 * DAY },
    { name: 'Nebula Credits x1200', category: 'currency_pack', priceCents: 999, stock: 120, opensIn: -DAY },
    { name: 'Nebula Credits x3000', category: 'currency_pack', priceCents: 1999, stock: 60, opensIn: -3 * HOUR },
    { name: 'Comet Trail Skin', category: 'skin', priceCents: 799, stock: 25, opensIn: -HOUR },
    { name: 'Void Hunter Armor', category: 'skin', priceCents: 1499, stock: 10, opensIn: -30 * MINUTE },
    { name: 'Solar Flare Wings', category: 'skin', priceCents: 1299, stock: 3, opensIn: -10 * MINUTE },
    { name: 'Rookie Pilot Bundle', category: 'bundle', priceCents: 1999, stock: 40, opensIn: -5 * MINUTE },
    { name: 'Midnight Drop: Eclipse Blade', category: 'skin', priceCents: 2499, stock: 5, opensIn: 2 * MINUTE },
    { name: 'Midnight Drop: Credits x5000', category: 'currency_pack', priceCents: 2999, stock: 20, opensIn: 5 * MINUTE },
    { name: 'Asteroid Miner Bundle', category: 'bundle', priceCents: 2999, stock: 15, opensIn: 10 * MINUTE },
    { name: 'Quasar Visor', category: 'skin', priceCents: 699, stock: 30, opensIn: 30 * MINUTE },
    { name: 'Fleet Commander Bundle', category: 'bundle', priceCents: 4999, stock: 8, opensIn: 2 * HOUR },
    { name: 'Nebula Credits x10000', category: 'currency_pack', priceCents: 7999, stock: 12, opensIn: 6 * HOUR },
    { name: 'Pulsar Rifle Skin', category: 'skin', priceCents: 999, stock: 20, opensIn: DAY },
    { name: 'Galactic Season Bundle', category: 'bundle', priceCents: 3999, stock: 25, opensIn: 2 * DAY },
    { name: 'Ion Storm Skin', category: 'skin', priceCents: 1199, stock: 15, opensIn: 3 * DAY },
    { name: 'Nebula Credits Starter', category: 'currency_pack', priceCents: 199, stock: 500, opensIn: 4 * DAY },
    { name: 'Wormhole Explorer Bundle', category: 'bundle', priceCents: 2499, stock: 18, opensIn: 5 * DAY },
    { name: 'Red Giant Cape', category: 'skin', priceCents: 899, stock: 22, opensIn: 6 * DAY },
    { name: 'Anniversary Mega Bundle', category: 'bundle', priceCents: 9999, stock: 5, opensIn: 7 * DAY },
  ],
  'Mythic Grove': [
    { name: 'Moonpetal Gems x100', category: 'currency_pack', priceCents: 299, stock: 300, opensIn: -3 * DAY },
    { name: 'Moonpetal Gems x550', category: 'currency_pack', priceCents: 999, stock: 150, opensIn: -DAY },
    { name: 'Moonpetal Gems x1500', category: 'currency_pack', priceCents: 2499, stock: 50, opensIn: -6 * HOUR },
    { name: 'Thornweaver Robe', category: 'skin', priceCents: 899, stock: 30, opensIn: -2 * HOUR },
    { name: 'Spirit Fox Companion', category: 'skin', priceCents: 1599, stock: 6, opensIn: -45 * MINUTE },
    { name: 'Druid Starter Bundle', category: 'bundle', priceCents: 1499, stock: 35, opensIn: -15 * MINUTE },
    { name: 'Golden Acorn Staff', category: 'skin', priceCents: 1999, stock: 2, opensIn: -MINUTE },
    { name: 'Harvest Moon Drop: Lantern Set', category: 'bundle', priceCents: 2999, stock: 10, opensIn: 3 * MINUTE },
    { name: 'Harvest Moon Drop: Gems x3000', category: 'currency_pack', priceCents: 3999, stock: 20, opensIn: 8 * MINUTE },
    { name: 'Elder Oak Armor', category: 'skin', priceCents: 1799, stock: 12, opensIn: 20 * MINUTE },
    { name: 'Fairy Ring Bundle', category: 'bundle', priceCents: 2499, stock: 20, opensIn: HOUR },
    { name: 'Moonpetal Gems x5000', category: 'currency_pack', priceCents: 6999, stock: 15, opensIn: 4 * HOUR },
    { name: 'Wisp Lantern Skin', category: 'skin', priceCents: 599, stock: 40, opensIn: 12 * HOUR },
    { name: 'Grove Guardian Bundle', category: 'bundle', priceCents: 4499, stock: 10, opensIn: DAY },
    { name: 'Frostbloom Cloak', category: 'skin', priceCents: 1299, stock: 18, opensIn: 2 * DAY },
    { name: 'Moonpetal Gems Starter', category: 'currency_pack', priceCents: 99, stock: 1000, opensIn: 3 * DAY },
    { name: 'Ancient Runes Bundle', category: 'bundle', priceCents: 3499, stock: 14, opensIn: 4 * DAY },
    { name: 'Sunspire Crown', category: 'skin', priceCents: 2299, stock: 7, opensIn: 5 * DAY },
    { name: 'Wildwood Pet Pack', category: 'bundle', priceCents: 1999, stock: 25, opensIn: 6 * DAY },
    { name: 'Solstice Festival Bundle', category: 'bundle', priceCents: 7999, stock: 6, opensIn: 7 * DAY },
  ],
};

/** Seeds players and offers into an empty database. Returns false if already seeded. */
export async function seedIfEmpty(db: Db, now: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    const existing = await tx.all('SELECT id FROM offers LIMIT 1');
    if (existing.length > 0) return false;

    for (const p of SEED_PLAYERS) {
      const id = randomUUID();
      await tx.all(
        'INSERT INTO players (id, username, display_name) VALUES (?, ?, ?) RETURNING id',
        [id, p.username, p.displayName],
      );
      await tx.all(
        'INSERT INTO credentials (player_id, password_hash) VALUES (?, ?) RETURNING player_id',
        [id, hashPassword(p.password)],
      );
    }

    for (const [game, offers] of Object.entries(GAMES)) {
      for (const o of offers) {
        await tx.all(
          `INSERT INTO offers (id, game, name, category, price_cents, opens_at, stock)
           VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`,
          [randomUUID(), game, o.name, o.category, o.priceCents, now + o.opensIn, o.stock],
        );
      }
    }
    return true;
  });
}
