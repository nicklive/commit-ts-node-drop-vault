# Decisions

## 1. Inventory and concurrency

**Options considered:** atomic conditional UPDATE; `SELECT … FOR UPDATE` row lock (Postgres); optimistic version column with retries; Redis Lua script.

**Choice:** one atomic conditional UPDATE on SQLite (built-in `node:sqlite`), written to stay Postgres-compatible.

```sql
UPDATE offers SET reserved = reserved + :qty
WHERE id = :id AND opens_at <= :now AND stock - sold - reserved >= :qty
RETURNING id
```

No row returned means the reservation failed (not open, or not enough units). The statement takes all units or none, so multi-unit holds are all-or-nothing. CHECK constraints on `offers` (`reserved >= 0`, `sold >= 0`, `sold + reserved <= stock`) are a database-level backstop: a buggy write fails instead of overselling.

Postgres compatibility: positional `?` placeholders, `RETURNING` instead of driver row counts, `ON CONFLICT … DO NOTHING`, text UUID ids, BIGINT epoch-ms timestamps, and services that only use an async `Db`/`Tx` interface (`server/src/db/types.ts`). Every state change is a conditional UPDATE, which Postgres re-checks after taking the row lock under READ COMMITTED.

**Trade-off accepted:** SQLite has a single writer, and the adapter queues transactions on one connection, so the 200-parallel test proves the logic but not real multi-connection contention. On Postgres, correctness rests on the conditional UPDATEs, not the queue; that path is not exercised by a test here.

## 2. Reservation expiry

**Options considered:** lazy release on access; periodic sweeper only; computing availability from active reservations (no `reserved` counter); Redis TTL keys.

**Choice:** reservations are rows with `expires_at`. Every transaction that reserves or handles a webhook first releases overdue holds for that offer, in the same transaction (`releaseExpired` in `server/src/inventory.ts`). A background sweeper calls `expireDue()` so displayed stock stays fresh. All time comes from an injectable `Clock`, so tests move time without waiting.

Release is a conditional `UPDATE reservations SET status = 'expired' WHERE status = 'active' AND expires_at <= now RETURNING …`, so a hold is returned exactly once even if two transactions race to release it. A reservation counts as expired at exactly `expires_at`.

**Trade-off accepted:** every write path must remember to call `releaseExpired` first; the stored `reserved` counter can include overdue holds until the next write or sweep.

The offer list and reservation status reads also release overdue holds first, so `available` never counts an expired hold. The sweeper runs every `SWEEP_SECONDS` (default 5) in `server/src/index.ts`.

## 3. Webhooks

**Idempotency:** two layers, in one transaction with the state change.
1. `webhook_events.event_id` is the primary key; `INSERT … ON CONFLICT DO NOTHING` makes a redelivered event a no-op.
2. `orders.reservation_id` is unique, so even a different event id for the same reservation cannot create a second order.

**Late `succeeded` after expiry and resale:** a webhook is on time only if it arrives before `expires_at` (overdue holds are released first). If it is late, the handler tries to take the units again with the same conditional UPDATE:
- units still free → order `confirmed` (outcome `confirmed_late`);
- units resold → order `refund_required`, stock untouched, never oversold.

Any well-formed webhook gets HTTP 200, even for an unknown reservation, so the provider stops retrying; a malformed one gets 400. The player sees the order status in My purchases. A `failed` webhook releases an active hold; for an already expired hold it is ignored.

**Trade-off accepted:** a late payer may get a refund instead of the item, and the refund itself is out of scope (only recorded).

## AI workflow

_To be completed._ Example where Claude was wrong: the first scaffold read the generic `PORT` environment variable for the API. When the app was run in a preview tool that sets `PORT` for the web server, the API took the web port and the page showed "Cannot GET /". Running the real UI caught it; the API now reads `API_PORT`, and Vite uses `strictPort` so a port clash fails loudly.
