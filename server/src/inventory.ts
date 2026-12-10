import { randomUUID } from 'node:crypto';
import type { Clock } from './clock.js';
import type { Db, Tx } from './db/types.js';

export const MIN_QUANTITY = 1;
export const MAX_QUANTITY = 3;

export type ReservationStatus = 'active' | 'paid' | 'expired' | 'failed';

export interface Reservation {
  id: string;
  offerId: string;
  playerId: string;
  quantity: number;
  status: ReservationStatus;
  createdAt: number;
  expiresAt: number;
}

export type ReserveErrorCode = 'INVALID_QUANTITY' | 'OFFER_NOT_FOUND' | 'NOT_OPEN' | 'SOLD_OUT';

export class ReserveError extends Error {
  constructor(
    readonly code: ReserveErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ReserveError';
  }
}

export interface PaymentEvent {
  /** Provider's unique id for this delivery; the same id may arrive more than once. */
  eventId: string;
  reservationId: string;
  status: 'succeeded' | 'failed';
}

export type PaymentOutcome =
  /** Payment confirmed inside the hold window: reserved units became sold. */
  | 'confirmed'
  /** Payment arrived after expiry, but stock was still free, so it was taken again. */
  | 'confirmed_late'
  /** Payment arrived after expiry and the units were gone: order kept for refund, no oversell. */
  | 'refund_required'
  /** Failed payment released the held units. */
  | 'released'
  /** Already processed (same event id, or an order already exists for this reservation). */
  | 'duplicate'
  /** Nothing to do (for example a failed event for a reservation that already expired). */
  | 'ignored'
  | 'unknown_reservation';

export interface InventoryOptions {
  db: Db;
  clock: Clock;
  /** How long a reservation holds its units, in milliseconds. */
  holdMs: number;
}

interface ReservationRow {
  id: string;
  offer_id: string;
  player_id: string;
  quantity: number;
}

/**
 * Lazy expiry: marks overdue active reservations as expired and returns their
 * units to the offers. Callers run it inside their own transaction, before
 * reading or changing stock, so availability is never computed from stale
 * holds.
 *
 * The status change is conditional (`WHERE status = 'active'`), so each
 * reservation is released exactly once even if two transactions race to
 * release it (Postgres re-checks the WHERE after the row lock).
 */
export async function releaseExpired(tx: Tx, now: number, offerId?: string): Promise<number> {
  const rows = offerId
    ? await tx.all<{ offer_id: string; quantity: number }>(
        `UPDATE reservations SET status = 'expired'
         WHERE status = 'active' AND expires_at <= ? AND offer_id = ?
         RETURNING offer_id, quantity`,
        [now, offerId],
      )
    : await tx.all<{ offer_id: string; quantity: number }>(
        `UPDATE reservations SET status = 'expired'
         WHERE status = 'active' AND expires_at <= ?
         RETURNING offer_id, quantity`,
        [now],
      );

  const perOffer = new Map<string, number>();
  for (const row of rows) {
    perOffer.set(row.offer_id, (perOffer.get(row.offer_id) ?? 0) + row.quantity);
  }
  // Sorted so concurrent releasers lock offers in the same order (no deadlocks on Postgres).
  for (const id of [...perOffer.keys()].sort()) {
    await tx.all('UPDATE offers SET reserved = reserved - ? WHERE id = ? RETURNING id', [
      perOffer.get(id)!,
      id,
    ]);
  }
  return rows.length;
}

export function createInventory({ db, clock, holdMs }: InventoryOptions) {
  /**
   * Holds `quantity` units for `holdMs`. All-or-nothing: the single conditional
   * UPDATE either takes every unit or none.
   */
  async function reserve(playerId: string, offerId: string, quantity: number): Promise<Reservation> {
    if (!Number.isInteger(quantity) || quantity < MIN_QUANTITY || quantity > MAX_QUANTITY) {
      throw new ReserveError(
        'INVALID_QUANTITY',
        `Quantity must be ${MIN_QUANTITY}-${MAX_QUANTITY}`,
      );
    }

    // Failures are returned, not thrown, so the transaction still commits the
    // expired holds it released.
    const result = await db.transaction(
      async (tx): Promise<Reservation | ReserveError> => {
        const now = clock.now();
        await releaseExpired(tx, now, offerId);

        const held = await tx.all(
          `UPDATE offers SET reserved = reserved + ?
           WHERE id = ? AND opens_at <= ? AND stock - sold - reserved >= ?
           RETURNING id`,
          [quantity, offerId, now, quantity],
        );

        if (held.length === 0) {
          const [offer] = await tx.all<{ opens_at: number }>(
            'SELECT opens_at FROM offers WHERE id = ?',
            [offerId],
          );
          if (!offer) return new ReserveError('OFFER_NOT_FOUND', 'Offer not found');
          if (offer.opens_at > now) return new ReserveError('NOT_OPEN', 'Drop is not open yet');
          return new ReserveError('SOLD_OUT', 'Not enough units available');
        }

        const reservation: Reservation = {
          id: randomUUID(),
          offerId,
          playerId,
          quantity,
          status: 'active',
          createdAt: now,
          expiresAt: now + holdMs,
        };
        await tx.all(
          `INSERT INTO reservations (id, offer_id, player_id, quantity, status, created_at, expires_at)
           VALUES (?, ?, ?, ?, 'active', ?, ?)
           RETURNING id`,
          [
            reservation.id,
            offerId,
            playerId,
            quantity,
            reservation.createdAt,
            reservation.expiresAt,
          ],
        );
        return reservation;
      },
    );

    if (result instanceof ReserveError) throw result;
    return result;
  }

  /** Releases every overdue hold. Used by the background sweeper. */
  async function expireDue(): Promise<number> {
    return db.transaction((tx) => releaseExpired(tx, clock.now()));
  }

  /**
   * Applies a payment provider webhook. Idempotent on two levels:
   * 1. `webhook_events.event_id` is unique: a redelivered event is a no-op.
   * 2. `orders.reservation_id` is unique: even a different event id for the
   *    same reservation can never create a second order.
   *
   * A reservation is confirmed only if the webhook arrives before it expires.
   * A late success tries to take the units again; if they were resold, the
   * order is recorded as `refund_required` and stock is untouched.
   */
  async function handlePaymentEvent(event: PaymentEvent): Promise<PaymentOutcome> {
    return db.transaction(async (tx): Promise<PaymentOutcome> => {
      const now = clock.now();

      const fresh = await tx.all(
        `INSERT INTO webhook_events (event_id, reservation_id, status, received_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (event_id) DO NOTHING
         RETURNING event_id`,
        [event.eventId, event.reservationId, event.status, now],
      );
      if (fresh.length === 0) return 'duplicate';

      const [res] = await tx.all<ReservationRow>(
        'SELECT id, offer_id, player_id, quantity FROM reservations WHERE id = ?',
        [event.reservationId],
      );
      if (!res) return 'unknown_reservation';

      // Expire first: a webhook arriving after expires_at is too late.
      await releaseExpired(tx, now, res.offer_id);

      if (event.status === 'failed') {
        const failed = await tx.all(
          `UPDATE reservations SET status = 'failed'
           WHERE id = ? AND status = 'active'
           RETURNING id`,
          [res.id],
        );
        if (failed.length === 0) return 'ignored';
        await tx.all('UPDATE offers SET reserved = reserved - ? WHERE id = ? RETURNING id', [
          res.quantity,
          res.offer_id,
        ]);
        return 'released';
      }

      // Claim the one order slot for this reservation.
      const orderId = randomUUID();
      const claimed = await tx.all(
        `INSERT INTO orders (id, reservation_id, player_id, offer_id, quantity, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'confirmed', ?)
         ON CONFLICT (reservation_id) DO NOTHING
         RETURNING id`,
        [orderId, res.id, res.player_id, res.offer_id, res.quantity, now],
      );
      if (claimed.length === 0) return 'duplicate';

      const paid = await tx.all(
        `UPDATE reservations SET status = 'paid'
         WHERE id = ? AND status = 'active'
         RETURNING id`,
        [res.id],
      );
      if (paid.length > 0) {
        await tx.all(
          'UPDATE offers SET reserved = reserved - ?, sold = sold + ? WHERE id = ? RETURNING id',
          [res.quantity, res.quantity, res.offer_id],
        );
        return 'confirmed';
      }

      // Late success: the hold is gone. Take the units again only if they are free.
      const retaken = await tx.all(
        `UPDATE offers SET sold = sold + ?
         WHERE id = ? AND stock - sold - reserved >= ?
         RETURNING id`,
        [res.quantity, res.offer_id, res.quantity],
      );
      if (retaken.length > 0) {
        await tx.all(`UPDATE reservations SET status = 'paid' WHERE id = ? RETURNING id`, [res.id]);
        return 'confirmed_late';
      }

      await tx.all(`UPDATE orders SET status = 'refund_required' WHERE id = ? RETURNING id`, [
        orderId,
      ]);
      return 'refund_required';
    });
  }

  return { reserve, expireDue, handlePaymentEvent };
}

export type Inventory = ReturnType<typeof createInventory>;
