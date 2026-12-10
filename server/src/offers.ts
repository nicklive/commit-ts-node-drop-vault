import type { Clock } from './clock.js';
import type { Db, SqlValue } from './db/types.js';
import { releaseExpired } from './inventory.js';

export const CATEGORIES = ['currency_pack', 'skin', 'bundle'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface OfferFilters {
  search?: string;
  game?: string;
  category?: Category;
  /** Opening time range, epoch ms, inclusive. */
  opensFrom?: number;
  opensTo?: number;
  /** Only drops that have opened. */
  liveOnly?: boolean;
}

export interface OfferDto {
  id: string;
  game: string;
  name: string;
  category: Category;
  priceCents: number;
  opensAt: number;
  stock: number;
  available: number;
  status: 'upcoming' | 'live' | 'sold_out';
}

interface OfferRow {
  id: string;
  game: string;
  name: string;
  category: Category;
  price_cents: number;
  opens_at: number;
  stock: number;
  reserved: number;
  sold: number;
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Lists offers. Overdue holds are released first (same lazy expiry as the
 * write paths), so `available` never counts an expired reservation.
 */
export async function listOffers(db: Db, clock: Clock, f: OfferFilters): Promise<OfferDto[]> {
  return db.transaction(async (tx) => {
    const now = clock.now();
    await releaseExpired(tx, now);

    const where: string[] = [];
    const params: SqlValue[] = [];
    if (f.search) {
      where.push(`LOWER(name) LIKE ? ESCAPE '\\'`);
      params.push(`%${escapeLike(f.search.toLowerCase())}%`);
    }
    if (f.game) {
      where.push('game = ?');
      params.push(f.game);
    }
    if (f.category) {
      where.push('category = ?');
      params.push(f.category);
    }
    if (f.opensFrom !== undefined) {
      where.push('opens_at >= ?');
      params.push(f.opensFrom);
    }
    if (f.opensTo !== undefined) {
      where.push('opens_at <= ?');
      params.push(f.opensTo);
    }
    if (f.liveOnly) {
      where.push('opens_at <= ?');
      params.push(now);
    }

    const rows = await tx.all<OfferRow>(
      `SELECT id, game, name, category, price_cents, opens_at, stock, reserved, sold
       FROM offers
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY opens_at, name`,
      params,
    );
    return rows.map((r) => toDto(r, now));
  });
}

export async function listGames(db: Db): Promise<string[]> {
  const rows = await db.transaction((tx) =>
    tx.all<{ game: string }>('SELECT DISTINCT game FROM offers ORDER BY game'),
  );
  return rows.map((r) => r.game);
}

function toDto(r: OfferRow, now: number): OfferDto {
  const available = r.stock - r.sold - r.reserved;
  return {
    id: r.id,
    game: r.game,
    name: r.name,
    category: r.category,
    priceCents: r.price_cents,
    opensAt: r.opens_at,
    stock: r.stock,
    available,
    status: r.opens_at > now ? 'upcoming' : available > 0 ? 'live' : 'sold_out',
  };
}
