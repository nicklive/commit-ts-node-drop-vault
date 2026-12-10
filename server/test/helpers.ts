import { randomUUID } from 'node:crypto';
import { ManualClock } from '../src/clock.js';
import { SqliteDb } from '../src/db/sqlite.js';
import { createInventory } from '../src/inventory.js';

export const MINUTE = 60_000;
export const HOLD_MS = 5 * MINUTE;
export const START = Date.UTC(2026, 11, 10, 12, 0, 0);

export interface OfferCounts {
  stock: number;
  reserved: number;
  sold: number;
}

/** A fresh in-memory database, a manual clock and an inventory service. */
export function setup() {
  const db = new SqliteDb(':memory:');
  const clock = new ManualClock(START);
  const inventory = createInventory({ db, clock, holdMs: HOLD_MS });

  async function createPlayer(): Promise<string> {
    const id = randomUUID();
    await db.transaction((tx) =>
      tx.all('INSERT INTO players (id, username, display_name) VALUES (?, ?, ?) RETURNING id', [
        id,
        `player-${id}`,
        'Test player',
      ]),
    );
    return id;
  }

  async function createOffer(stock: number, opensAt = START - MINUTE): Promise<string> {
    const id = randomUUID();
    await db.transaction((tx) =>
      tx.all(
        `INSERT INTO offers (id, game, name, category, price_cents, opens_at, stock)
         VALUES (?, 'Test Game', 'Test offer', 'bundle', 499, ?, ?) RETURNING id`,
        [id, opensAt, stock],
      ),
    );
    return id;
  }

  async function offerCounts(offerId: string): Promise<OfferCounts> {
    const [row] = await db.transaction((tx) =>
      tx.all<OfferCounts>('SELECT stock, reserved, sold FROM offers WHERE id = ?', [offerId]),
    );
    return { stock: row.stock, reserved: row.reserved, sold: row.sold };
  }

  async function reservationStatus(id: string): Promise<string> {
    const [row] = await db.transaction((tx) =>
      tx.all<{ status: string }>('SELECT status FROM reservations WHERE id = ?', [id]),
    );
    return row.status;
  }

  async function ordersFor(reservationId: string) {
    return db.transaction((tx) =>
      tx.all<{ id: string; status: string; quantity: number }>(
        'SELECT id, status, quantity FROM orders WHERE reservation_id = ?',
        [reservationId],
      ),
    );
  }

  return {
    db,
    clock,
    inventory,
    createPlayer,
    createOffer,
    offerCounts,
    reservationStatus,
    ordersFor,
  };
}
