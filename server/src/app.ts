import express, { type NextFunction, type Request, type Response } from 'express';
import { bearerToken, login, logout, requirePlayer } from './auth.js';
import type { Clock } from './clock.js';
import type { Db } from './db/types.js';
import {
  type Inventory,
  type PaymentEvent,
  ReserveError,
  releaseExpired,
} from './inventory.js';
import { createMockProvider } from './mock-provider.js';
import { CATEGORIES, type Category, listGames, listOffers } from './offers.js';

export interface AppDeps {
  db: Db;
  clock: Clock;
  inventory: Inventory;
  holdMs: number;
  /** Webhook target for the mock provider; a function so tests can bind a port first. */
  webhookUrl: () => string;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const RESERVE_ERROR_STATUS: Record<ReserveError['code'], number> = {
  INVALID_QUANTITY: 400,
  OFFER_NOT_FOUND: 404,
  NOT_OPEN: 409,
  SOLD_OUT: 409,
};

function optionalNumber(value: unknown, name: string): number | undefined {
  if (value === undefined || value === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new HttpError(400, 'BAD_REQUEST', `${name} must be a number`);
  return n;
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

export function createApp(deps: AppDeps) {
  const { db, clock, inventory } = deps;
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));

  const auth = requirePlayer(db);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/meta', async (_req, res) => {
    res.json({
      games: await listGames(db),
      categories: CATEGORIES,
      holdMinutes: deps.holdMs / 60_000,
      serverNow: clock.now(),
    });
  });

  // --- Auth ---------------------------------------------------------------

  app.post('/api/login', async (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      throw new HttpError(400, 'BAD_REQUEST', 'username and password are required');
    }
    const result = await login(db, clock, username, password);
    if (!result) throw new HttpError(401, 'BAD_CREDENTIALS', 'Wrong username or password');
    res.json(result);
  });

  app.post('/api/logout', auth, async (req, res) => {
    await logout(db, bearerToken(req)!);
    res.status(204).end();
  });

  app.get('/api/me', auth, (req, res) => {
    res.json({ player: req.player });
  });

  // --- Offers -------------------------------------------------------------

  app.get('/api/offers', async (req, res) => {
    const category = optionalString(req.query.category);
    if (category && !CATEGORIES.includes(category as Category)) {
      throw new HttpError(400, 'BAD_REQUEST', `category must be one of ${CATEGORIES.join(', ')}`);
    }
    const offers = await listOffers(db, clock, {
      search: optionalString(req.query.search),
      game: optionalString(req.query.game),
      category: category as Category | undefined,
      opensFrom: optionalNumber(req.query.opensFrom, 'opensFrom'),
      opensTo: optionalNumber(req.query.opensTo, 'opensTo'),
      liveOnly: req.query.live === 'true',
    });
    res.json({ offers, serverNow: clock.now() });
  });

  // --- Reservations -------------------------------------------------------

  app.post('/api/reservations', auth, async (req, res) => {
    const { offerId, quantity } = req.body ?? {};
    if (typeof offerId !== 'string') throw new HttpError(400, 'BAD_REQUEST', 'offerId is required');
    const reservation = await inventory.reserve(req.player!.id, offerId, Number(quantity));
    const [{ price_cents }] = await db.transaction((tx) =>
      tx.all<{ price_cents: number }>('SELECT price_cents FROM offers WHERE id = ?', [offerId]),
    );
    const paymentUrl =
      `/provider/pay/${reservation.id}?amount=${price_cents * reservation.quantity}` +
      `&return=${encodeURIComponent(`/?reservation=${reservation.id}`)}`;
    res.status(201).json({ reservation, paymentUrl, serverNow: clock.now() });
  });

  app.get('/api/reservations/:id', auth, async (req, res) => {
    const view = await db.transaction(async (tx) => {
      await releaseExpired(tx, clock.now());
      const [row] = await tx.all<{
        id: string;
        offer_id: string;
        offer_name: string;
        price_cents: number;
        quantity: number;
        status: string;
        expires_at: number;
        order_status: string | null;
      }>(
        `SELECT r.id, r.offer_id, o.name AS offer_name, o.price_cents, r.quantity, r.status,
                r.expires_at, ord.status AS order_status
         FROM reservations r
         JOIN offers o ON o.id = r.offer_id
         LEFT JOIN orders ord ON ord.reservation_id = r.id
         WHERE r.id = ? AND r.player_id = ?`,
        [req.params.id, req.player!.id],
      );
      return row;
    });
    // Another player's reservation looks the same as a missing one.
    if (!view) throw new HttpError(404, 'NOT_FOUND', 'Reservation not found');
    res.json({
      reservation: {
        id: view.id,
        offerId: view.offer_id,
        offerName: view.offer_name,
        totalCents: view.price_cents * view.quantity,
        quantity: view.quantity,
        status: view.status,
        expiresAt: view.expires_at,
        orderStatus: view.order_status,
      },
      serverNow: clock.now(),
    });
  });

  // --- My purchases -------------------------------------------------------

  app.get('/api/purchases', auth, async (req, res) => {
    const rows = await db.transaction((tx) =>
      tx.all<{
        id: string;
        offer_name: string;
        game: string;
        quantity: number;
        price_cents: number;
        status: string;
        created_at: number;
      }>(
        `SELECT ord.id, o.name AS offer_name, o.game, ord.quantity, o.price_cents, ord.status,
                ord.created_at
         FROM orders ord JOIN offers o ON o.id = ord.offer_id
         WHERE ord.player_id = ?
         ORDER BY ord.created_at DESC`,
        [req.player!.id],
      ),
    );
    res.json({
      purchases: rows.map((r) => ({
        id: r.id,
        offerName: r.offer_name,
        game: r.game,
        quantity: r.quantity,
        totalCents: r.price_cents * r.quantity,
        status: r.status,
        createdAt: r.created_at,
      })),
    });
  });

  // --- Payment webhook (server to server, from the provider) ---------------

  app.post('/api/webhooks/payments', async (req, res) => {
    const { eventId, reservationId, status } = req.body ?? {};
    if (
      typeof eventId !== 'string' ||
      typeof reservationId !== 'string' ||
      (status !== 'succeeded' && status !== 'failed')
    ) {
      throw new HttpError(400, 'BAD_REQUEST', 'eventId, reservationId and status are required');
    }
    const event: PaymentEvent = { eventId, reservationId, status };
    const outcome = await inventory.handlePaymentEvent(event);
    // Always 200 for a well-formed event, so the provider stops retrying.
    res.json({ received: true, outcome });
  });

  // --- Mock payment provider (a separate party, mounted here for convenience)

  app.use('/provider', createMockProvider({ webhookUrl: deps.webhookUrl }));

  // --- Errors ---------------------------------------------------------------

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'NOT_FOUND', message: 'No such endpoint' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ReserveError) {
      res.status(RESERVE_ERROR_STATUS[err.code]).json({ error: err.code, message: err.message });
      return;
    }
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.code, message: err.message });
      return;
    }
    // body-parser errors (malformed JSON, too large) carry a 4xx status.
    const status = (err as { status?: unknown }).status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      res.status(status).json({ error: 'BAD_REQUEST', message: 'Malformed request' });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'INTERNAL', message: 'Something went wrong' });
  });

  return app;
}
