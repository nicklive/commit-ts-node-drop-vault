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

**Setup.** Claude Code ran in the repo with `CLAUDE.md` as its standing rules: follow the brief, bare scaffold only, inventory correctness first, a purchase is confirmed only by the webhook, explain core changes and their trade-offs before making them, and never claim something works without checking it. A few working rules were added during the session as Claude Code memory notes: keep `AI_LOG.md` free of personal details, add no co-author trailer to commits, and start the dev server and check the app in a browser at the end of every step.

**How the work was run.**
1. Planning only, no code: Claude turned the brief into a checklist and laid out options for the three decisions. I chose each option (for example "SQLite now, but keep the SQL Postgres-compatible").
2. Built in small steps, each ending with tests, lint, build, a check in the browser pane, and a commit: scaffold → inventory core with the two proof tests → HTTP API and mock provider → UI (layout, login, offer list, checkout, purchases).
3. The core was tested before any UI existed. To show the proof tests can actually fail, Claude broke the core on purpose and reverted each break afterwards: removing the stock condition (with the database CHECK also disabled) let the 200-parallel test oversell; removing the event-id dedupe and the unique order per reservation made the duplicate-webhook tests fail; disabling lazy expiry made the expiry tests fail. With only the app-level stock condition removed, the database CHECK constraint still stopped the oversell.
4. Every UI step was checked by clicking through the real app, not just by type checks: double webhook delivery, decline, a 30-second hold expiring, a late payment after the units were resold, and two players kept apart.

**Where Claude was wrong.** The first scaffold read the generic `PORT` environment variable for the API. The browser preview tool sets `PORT` for the web server, so the API took the web port, Vite moved to another port, and the page showed "Cannot GET /". Type checks and tests passed; only running the real UI caught it. The API now reads `API_PORT`, the Vite proxy uses the same variable, and Vite uses `strictPort` so a port clash fails loudly instead of moving silently.

Smaller misses caught the same way:
- Two in-flight requests both got a 401 after a reset and showed the "session ended" message twice. Now only the request that used the current token reports it.
- A first version of the offer list hook set React state directly in an effect, which the React hooks lint rule rejected. It was restructured so state changes only when a response arrives.
