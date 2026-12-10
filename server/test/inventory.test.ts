import { afterEach, describe, expect, it } from 'vitest';
import { HOLD_MS, MINUTE, START, setup } from './helpers.js';

describe('reserve rules', () => {
  let ctx: ReturnType<typeof setup>;
  afterEach(() => ctx.db.close());

  it('rejects a drop that has not opened, then allows it once open', async () => {
    ctx = setup();
    const offerId = await ctx.createOffer(5, START + MINUTE);
    const player = await ctx.createPlayer();

    await expect(ctx.inventory.reserve(player, offerId, 1)).rejects.toMatchObject({
      code: 'NOT_OPEN',
    });
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 5, reserved: 0, sold: 0 });

    ctx.clock.advance(MINUTE);
    await ctx.inventory.reserve(player, offerId, 1);
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 5, reserved: 1, sold: 0 });
  });

  it.each([0, 4, -1, 1.5, Number.NaN])('rejects quantity %s', async (quantity) => {
    ctx = setup();
    const offerId = await ctx.createOffer(5);
    const player = await ctx.createPlayer();
    await expect(ctx.inventory.reserve(player, offerId, quantity)).rejects.toMatchObject({
      code: 'INVALID_QUANTITY',
    });
  });

  it('multi-unit reservations are all-or-nothing', async () => {
    ctx = setup();
    const offerId = await ctx.createOffer(2);
    const player = await ctx.createPlayer();

    await expect(ctx.inventory.reserve(player, offerId, 3)).rejects.toMatchObject({
      code: 'SOLD_OUT',
    });
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 2, reserved: 0, sold: 0 });
  });

  it('rejects an unknown offer', async () => {
    ctx = setup();
    const player = await ctx.createPlayer();
    await expect(ctx.inventory.reserve(player, 'missing', 1)).rejects.toMatchObject({
      code: 'OFFER_NOT_FOUND',
    });
  });

  it('the database refuses a write that would oversell, even bypassing the service', async () => {
    ctx = setup();
    const offerId = await ctx.createOffer(3);
    await expect(
      ctx.db.transaction((tx) =>
        tx.all('UPDATE offers SET sold = 4 WHERE id = ? RETURNING id', [offerId]),
      ),
    ).rejects.toThrow(/CHECK constraint/);
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 3, reserved: 0, sold: 0 });
  });
});

describe('payment webhook', () => {
  let ctx: ReturnType<typeof setup>;
  afterEach(() => ctx.db.close());

  it('a failed payment releases the held units', async () => {
    ctx = setup();
    const offerId = await ctx.createOffer(5);
    const player = await ctx.createPlayer();
    const r = await ctx.inventory.reserve(player, offerId, 2);

    expect(
      await ctx.inventory.handlePaymentEvent({ eventId: 'e1', reservationId: r.id, status: 'failed' }),
    ).toBe('released');
    expect(await ctx.reservationStatus(r.id)).toBe('failed');
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 5, reserved: 0, sold: 0 });
    expect(await ctx.ordersFor(r.id)).toHaveLength(0);
  });

  it('a second success with a different event id still gives one order', async () => {
    ctx = setup();
    const offerId = await ctx.createOffer(5);
    const player = await ctx.createPlayer();
    const r = await ctx.inventory.reserve(player, offerId, 1);

    await ctx.inventory.handlePaymentEvent({ eventId: 'a', reservationId: r.id, status: 'succeeded' });
    expect(
      await ctx.inventory.handlePaymentEvent({ eventId: 'b', reservationId: r.id, status: 'succeeded' }),
    ).toBe('duplicate');
    expect(await ctx.ordersFor(r.id)).toHaveLength(1);
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 5, reserved: 0, sold: 1 });
  });

  it('a success arriving exactly at expiry is late', async () => {
    ctx = setup();
    const offerId = await ctx.createOffer(1);
    const player = await ctx.createPlayer();
    const r = await ctx.inventory.reserve(player, offerId, 1);

    ctx.clock.advance(HOLD_MS);
    // Stock is still free, so the late payment takes it again.
    expect(
      await ctx.inventory.handlePaymentEvent({ eventId: 'e', reservationId: r.id, status: 'succeeded' }),
    ).toBe('confirmed_late');
    expect(await ctx.reservationStatus(r.id)).toBe('paid');
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 1, reserved: 0, sold: 1 });
  });

  it('a late success after the units were resold is refund_required and never oversells', async () => {
    ctx = setup();
    const offerId = await ctx.createOffer(2);
    const slow = await ctx.createPlayer();
    const fast = await ctx.createPlayer();

    const late = await ctx.inventory.reserve(slow, offerId, 2);
    ctx.clock.advance(HOLD_MS);
    const resold = await ctx.inventory.reserve(fast, offerId, 2);
    await ctx.inventory.handlePaymentEvent({
      eventId: 'fast',
      reservationId: resold.id,
      status: 'succeeded',
    });

    expect(
      await ctx.inventory.handlePaymentEvent({
        eventId: 'slow',
        reservationId: late.id,
        status: 'succeeded',
      }),
    ).toBe('refund_required');

    const orders = await ctx.ordersFor(late.id);
    expect(orders).toHaveLength(1);
    expect(orders[0].status).toBe('refund_required');
    expect(await ctx.reservationStatus(late.id)).toBe('expired');
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 2, reserved: 0, sold: 2 });

    // Redelivery of the late event changes nothing.
    expect(
      await ctx.inventory.handlePaymentEvent({
        eventId: 'slow',
        reservationId: late.id,
        status: 'succeeded',
      }),
    ).toBe('duplicate');
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 2, reserved: 0, sold: 2 });
  });

  it('a failed event after expiry is ignored', async () => {
    ctx = setup();
    const offerId = await ctx.createOffer(2);
    const player = await ctx.createPlayer();
    const r = await ctx.inventory.reserve(player, offerId, 1);
    ctx.clock.advance(HOLD_MS);

    expect(
      await ctx.inventory.handlePaymentEvent({ eventId: 'f', reservationId: r.id, status: 'failed' }),
    ).toBe('ignored');
    expect(await ctx.offerCounts(offerId)).toEqual({ stock: 2, reserved: 0, sold: 0 });
  });

  it('an unknown reservation is acknowledged without changes', async () => {
    ctx = setup();
    expect(
      await ctx.inventory.handlePaymentEvent({
        eventId: 'x',
        reservationId: 'missing',
        status: 'succeeded',
      }),
    ).toBe('unknown_reservation');
  });
});
