import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createSession } from '../src/auth.js';
import { SEED_PLAYERS, seedIfEmpty } from '../src/seed.js';
import { HOLD_MS, MINUTE, START, setup } from './helpers.js';

/** Real HTTP server on a random port, so the mock provider can call the webhook. */
async function startApi() {
  const ctx = setup();
  let baseUrl = '';
  const app = createApp({
    db: ctx.db,
    clock: ctx.clock,
    inventory: ctx.inventory,
    holdMs: HOLD_MS,
    webhookUrl: () => `${baseUrl}/api/webhooks/payments`,
  });
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const http = request(baseUrl);

  async function playerWithToken() {
    const id = await ctx.createPlayer();
    return { id, token: await createSession(ctx.db, ctx.clock, id) };
  }

  const close = () =>
    new Promise<void>((resolve) => {
      server.close(() => resolve());
      ctx.db.close();
    });

  return { ...ctx, http, playerWithToken, close };
}

let api: Awaited<ReturnType<typeof startApi>>;
afterEach(() => api.close());

describe('HTTP: reservations', () => {
  it('200 parallel POST /api/reservations from different players on 20 units give exactly 20 x 201', async () => {
    api = await startApi();
    const offerId = await api.createOffer(20);
    const players = await Promise.all(Array.from({ length: 200 }, () => api.playerWithToken()));

    const responses = await Promise.all(
      players.map((p) =>
        api.http
          .post('/api/reservations')
          .set('authorization', `Bearer ${p.token}`)
          .send({ offerId, quantity: 1 }),
      ),
    );

    expect(responses.filter((r) => r.status === 201)).toHaveLength(20);
    const rejected = responses.filter((r) => r.status !== 201);
    expect(rejected).toHaveLength(180);
    expect(rejected.every((r) => r.status === 409 && r.body.error === 'SOLD_OUT')).toBe(true);
    expect(await api.offerCounts(offerId)).toEqual({ stock: 20, reserved: 20, sold: 0 });
  });

  it('requires login', async () => {
    api = await startApi();
    const offerId = await api.createOffer(5);
    const res = await api.http.post('/api/reservations').send({ offerId, quantity: 1 });
    expect(res.status).toBe(401);
  });

  it('maps reserve errors to HTTP status codes', async () => {
    api = await startApi();
    const p = await api.playerWithToken();
    const upcoming = await api.createOffer(5, START + MINUTE);
    const post = (body: object) =>
      api.http.post('/api/reservations').set('authorization', `Bearer ${p.token}`).send(body);

    expect((await post({ offerId: upcoming, quantity: 1 })).status).toBe(409);
    expect((await post({ offerId: upcoming, quantity: 9 })).status).toBe(400);
    expect((await post({ offerId: 'nope', quantity: 1 })).status).toBe(404);
  });
});

describe('HTTP: checkout through the mock provider', () => {
  it('pay page -> webhook -> order; the redirect alone confirms nothing', async () => {
    api = await startApi();
    const offerId = await api.createOffer(5);
    const p = await api.playerWithToken();
    const auth = { authorization: `Bearer ${p.token}` };

    const created = await api.http
      .post('/api/reservations')
      .set(auth)
      .send({ offerId, quantity: 2 });
    expect(created.status).toBe(201);
    const { reservation, paymentUrl } = created.body;

    // Before paying, there is no order.
    const before = await api.http.get(`/api/reservations/${reservation.id}`).set(auth);
    expect(before.body.reservation).toMatchObject({ status: 'active', orderStatus: null });

    const page = await api.http.get(paymentUrl);
    expect(page.status).toBe(200);
    expect(page.text).toContain('MockPay');

    // Pay with "deliver twice": the provider POSTs the same event two times.
    const paid = await api.http
      .post(paymentUrl.split('?')[0] + '?return=' + encodeURIComponent(`/?reservation=${reservation.id}`))
      .type('form')
      .send({ outcome: 'succeeded', duplicate: 'on' });
    expect(paid.status).toBe(303);
    expect(paid.headers.location).toBe(`/?reservation=${reservation.id}`);

    const after = await api.http.get(`/api/reservations/${reservation.id}`).set(auth);
    expect(after.body.reservation).toMatchObject({ status: 'paid', orderStatus: 'confirmed' });

    const purchases = await api.http.get('/api/purchases').set(auth);
    expect(purchases.body.purchases).toHaveLength(1);
    expect(purchases.body.purchases[0]).toMatchObject({ quantity: 2, status: 'confirmed' });
    expect(await api.offerCounts(offerId)).toEqual({ stock: 5, reserved: 0, sold: 2 });

    // The pay page now shows both deliveries: one confirmed, one duplicate.
    const receipt = await api.http.get(paymentUrl);
    expect(receipt.text).toContain('HTTP 200 confirmed');
    expect(receipt.text).toContain('HTTP 200 duplicate');
  });

  it('a declined payment releases the units', async () => {
    api = await startApi();
    const offerId = await api.createOffer(3);
    const p = await api.playerWithToken();
    const created = await api.http
      .post('/api/reservations')
      .set('authorization', `Bearer ${p.token}`)
      .send({ offerId, quantity: 3 });

    await api.http
      .post(`/provider/pay/${created.body.reservation.id}`)
      .type('form')
      .send({ outcome: 'failed' });

    expect(await api.offerCounts(offerId)).toEqual({ stock: 3, reserved: 0, sold: 0 });
  });

  it('rejects a malformed webhook with 400 and an unknown reservation with 200', async () => {
    api = await startApi();
    expect((await api.http.post('/api/webhooks/payments').send({ eventId: 'x' })).status).toBe(400);
    const unknown = await api.http
      .post('/api/webhooks/payments')
      .send({ eventId: 'x', reservationId: 'missing', status: 'succeeded' });
    expect(unknown.status).toBe(200);
    expect(unknown.body.outcome).toBe('unknown_reservation');
  });
});

describe('HTTP: login and My purchases', () => {
  it('logs in seeded players and rejects a wrong password', async () => {
    api = await startApi();
    await seedIfEmpty(api.db, START);
    const [alice] = SEED_PLAYERS;

    const ok = await api.http.post('/api/login').send(alice);
    expect(ok.status).toBe(200);
    expect(ok.body.player.username).toBe('alice');

    const me = await api.http.get('/api/me').set('authorization', `Bearer ${ok.body.token}`);
    expect(me.body.player.username).toBe('alice');

    const bad = await api.http.post('/api/login').send({ username: 'alice', password: 'wrong' });
    expect(bad.status).toBe(401);
  });

  it("a player cannot see another player's purchases or reservations", async () => {
    api = await startApi();
    const offerId = await api.createOffer(5);
    const a = await api.playerWithToken();
    const b = await api.playerWithToken();

    const created = await api.http
      .post('/api/reservations')
      .set('authorization', `Bearer ${a.token}`)
      .send({ offerId, quantity: 1 });
    await api.inventory.handlePaymentEvent({
      eventId: 'e',
      reservationId: created.body.reservation.id,
      status: 'succeeded',
    });

    const aPurchases = await api.http.get('/api/purchases').set('authorization', `Bearer ${a.token}`);
    const bPurchases = await api.http.get('/api/purchases').set('authorization', `Bearer ${b.token}`);
    expect(aPurchases.body.purchases).toHaveLength(1);
    expect(bPurchases.body.purchases).toHaveLength(0);

    const peek = await api.http
      .get(`/api/reservations/${created.body.reservation.id}`)
      .set('authorization', `Bearer ${b.token}`);
    expect(peek.status).toBe(404);
  });

  it('logout invalidates the token', async () => {
    api = await startApi();
    const p = await api.playerWithToken();
    const auth = { authorization: `Bearer ${p.token}` };
    expect((await api.http.post('/api/logout').set(auth)).status).toBe(204);
    expect((await api.http.get('/api/me').set(auth)).status).toBe(401);
  });
});

describe('HTTP: offer list', () => {
  it('seeds ~40 offers over 2 games and 3 categories, with drops opening soon', async () => {
    api = await startApi();
    await seedIfEmpty(api.db, START);
    const { body } = await api.http.get('/api/offers');
    const offers = body.offers as { game: string; category: string; opensAt: number }[];

    expect(offers).toHaveLength(40);
    expect(new Set(offers.map((o) => o.game)).size).toBe(2);
    expect(new Set(offers.map((o) => o.category))).toEqual(
      new Set(['currency_pack', 'skin', 'bundle']),
    );
    const opensWithin10Min = offers.filter((o) => o.opensAt > START && o.opensAt <= START + 10 * MINUTE);
    expect(opensWithin10Min.length).toBeGreaterThan(0);
  });

  it('filters by search, game, category, date range and live only', async () => {
    api = await startApi();
    await seedIfEmpty(api.db, START);
    const get = async (query: Record<string, string | number>) =>
      (await api.http.get('/api/offers').query(query)).body.offers as {
        name: string;
        game: string;
        category: string;
        opensAt: number;
        status: string;
      }[];

    const search = await get({ search: 'nebula CREDITS' });
    expect(search.length).toBeGreaterThan(0);
    expect(search.every((o) => o.name.toLowerCase().includes('nebula credits'))).toBe(true);

    expect((await get({ search: '%' })).length).toBe(0);

    const grove = await get({ game: 'Mythic Grove' });
    expect(grove).toHaveLength(20);

    const skins = await get({ category: 'skin' });
    expect(skins.every((o) => o.category === 'skin')).toBe(true);

    const range = await get({ opensFrom: START, opensTo: START + 10 * MINUTE });
    expect(range.length).toBeGreaterThan(0);
    expect(range.every((o) => o.opensAt >= START && o.opensAt <= START + 10 * MINUTE)).toBe(true);

    const live = await get({ live: 'true' });
    expect(live.every((o) => o.opensAt <= START && o.status !== 'upcoming')).toBe(true);

    expect((await api.http.get('/api/offers').query({ category: 'hat' })).status).toBe(400);
  });

  it('available stock excludes expired holds on read', async () => {
    api = await startApi();
    const offerId = await api.createOffer(4);
    const p = await api.playerWithToken();
    await api.http
      .post('/api/reservations')
      .set('authorization', `Bearer ${p.token}`)
      .send({ offerId, quantity: 3 });

    const find = async () =>
      ((await api.http.get('/api/offers')).body.offers as { id: string; available: number }[]).find(
        (o) => o.id === offerId,
      )!;
    expect((await find()).available).toBe(1);
    api.clock.advance(HOLD_MS);
    expect((await find()).available).toBe(4);
  });
});
