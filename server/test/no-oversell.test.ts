import { afterEach, describe, expect, it } from 'vitest';
import { ReserveError } from '../src/inventory.js';
import { setup } from './helpers.js';

// Required proof test 1 (brief §3): no oversell.
describe('no oversell', () => {
  let ctx: ReturnType<typeof setup>;
  afterEach(() => ctx.db.close());

  it('200 parallel reserve attempts from different players on a 20-unit offer give exactly 20 reservations', async () => {
    ctx = setup();
    const offerId = await ctx.createOffer(20);
    const players = await Promise.all(Array.from({ length: 200 }, () => ctx.createPlayer()));

    const results = await Promise.allSettled(
      players.map((playerId) => ctx.inventory.reserve(playerId, offerId, 1)),
    );

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

    expect(succeeded).toHaveLength(20);
    expect(failed).toHaveLength(180);
    for (const f of failed) {
      expect(f.reason).toBeInstanceOf(ReserveError);
      expect((f.reason as ReserveError).code).toBe('SOLD_OUT');
    }

    const counts = await ctx.offerCounts(offerId);
    expect(counts).toEqual({ stock: 20, reserved: 20, sold: 0 });

    const [{ held }] = await ctx.db.transaction((tx) =>
      tx.all<{ held: number }>(
        `SELECT COALESCE(SUM(quantity), 0) AS held FROM reservations
         WHERE offer_id = ? AND status = 'active'`,
        [offerId],
      ),
    );
    expect(held).toBe(20);
  });
});
