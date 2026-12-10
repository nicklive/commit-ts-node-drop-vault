import { afterEach, describe, expect, it } from 'vitest';
import { HOLD_MS, setup } from './helpers.js';

// Required proof test 2 (brief §3): expiry and duplicate webhook, with a
// controlled clock and no real waiting.
describe('expiry and duplicate webhook', () => {
  let ctx: ReturnType<typeof setup>;
  afterEach(() => ctx.db.close());

  it('an unpaid reservation expires and its units return to stock', async () => {
    ctx = setup();
    const offerId = await ctx.createOffer(5);
    const player = await ctx.createPlayer();

    const reservation = await ctx.inventory.reserve(player, offerId, 3);
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 5, reserved: 3, sold: 0 });

    // One millisecond before the deadline the hold is still there.
    ctx.clock.advance(HOLD_MS - 1);
    expect(await ctx.inventory.expireDue()).toBe(0);
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 5, reserved: 3, sold: 0 });

    ctx.clock.advance(1);
    expect(await ctx.inventory.expireDue()).toBe(1);
    expect(await ctx.reservationStatus(reservation.id)).toBe('expired');
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 5, reserved: 0, sold: 0 });

    // The units are available to everyone again: another player can take all 5.
    const other = await ctx.createPlayer();
    await ctx.inventory.reserve(other, offerId, 3);
    await ctx.inventory.reserve(other, offerId, 2);
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 5, reserved: 5, sold: 0 });
  });

  it('expiry also happens lazily on the next reserve, without the sweeper', async () => {
    ctx = setup();
    const offerId = await ctx.createOffer(2);
    const first = await ctx.createPlayer();
    const second = await ctx.createPlayer();

    await ctx.inventory.reserve(first, offerId, 2);
    await expect(ctx.inventory.reserve(second, offerId, 1)).rejects.toMatchObject({
      code: 'SOLD_OUT',
    });

    ctx.clock.advance(HOLD_MS);
    await ctx.inventory.reserve(second, offerId, 2);
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 2, reserved: 2, sold: 0 });
  });

  it('a webhook delivered twice gives one order', async () => {
    ctx = setup();
    const offerId = await ctx.createOffer(10);
    const player = await ctx.createPlayer();
    const reservation = await ctx.inventory.reserve(player, offerId, 2);

    const event = { eventId: 'evt_1', reservationId: reservation.id, status: 'succeeded' as const };
    expect(await ctx.inventory.handlePaymentEvent(event)).toBe('confirmed');
    expect(await ctx.inventory.handlePaymentEvent(event)).toBe('duplicate');

    const orders = await ctx.ordersFor(reservation.id);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ status: 'confirmed', quantity: 2 });
    expect(await ctx.reservationStatus(reservation.id)).toBe('paid');
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 10, reserved: 0, sold: 2 });
  });

  it('concurrent duplicate deliveries still give one order', async () => {
    ctx = setup();
    const offerId = await ctx.createOffer(10);
    const player = await ctx.createPlayer();
    const reservation = await ctx.inventory.reserve(player, offerId, 1);

    const event = { eventId: 'evt_2', reservationId: reservation.id, status: 'succeeded' as const };
    const outcomes = await Promise.all(
      Array.from({ length: 5 }, () => ctx.inventory.handlePaymentEvent(event)),
    );

    expect(outcomes.filter((o) => o === 'confirmed')).toHaveLength(1);
    expect(outcomes.filter((o) => o === 'duplicate')).toHaveLength(4);
    expect(await ctx.ordersFor(reservation.id)).toHaveLength(1);
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 10, reserved: 0, sold: 1 });
  });
});
