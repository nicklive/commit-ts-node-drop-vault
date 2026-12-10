# DropVault Lite

A small store for limited in-game offer drops: players reserve units for a short window, and a purchase is confirmed only by the payment provider's webhook.

Everything in the brief's "Must work" list is implemented: offers with filters and countdowns, 1–3 unit holds with expiry, a mock payment provider whose webhook confirms the purchase, idempotent webhooks, login with two seeded players, and My purchases. The two proof tests are in `server/test/`.

## Run it

Requires Node 22.13 or later (uses the built-in `node:sqlite`, so there is no native build step).

```bash
npm ci
npm run dev
```

- Web: http://localhost:5173 (also proxies `/api` and `/provider` to the server)
- API: http://localhost:3001

The database lives in `server/data/dropvault.db` and is seeded on first start. Drop opening times are relative to the seed time (several open 2–10 minutes after the first start). To reseed with fresh times, stop the server and run `npm run reset`.

To watch a hold expire without waiting 5 minutes, start with a 30-second hold:

```bash
RESERVATION_MINUTES=0.5 npm run dev
```

### Trying the checkout

1. Log in, pick a live drop, choose 1–3 units and press **Reserve**. The panel on the right shows the hold countdown.
2. Press **Pay** to open the MockPay page. Choose **Pay (succeed)** or **Decline (fail)**; tick "Deliver the webhook twice" to send a duplicate.
3. Back in the store, the panel waits for the server: the purchase counts only once the provider's webhook has been processed, never because the browser came back. One player can hold one reservation at a time in the UI.

## Test logins

Two players are seeded on first start. There is no registration.

| Player | Username | Password |
|---|---|---|
| Alice | `alice` | `alice-pass` |
| Bob | `bob` | `bob-pass` |

Log in as each one to check that a player only sees their own purchases. The login form in the app points to this section.

## Other commands

| Command | What it does |
|---|---|
| `npm run test` | Server tests (Vitest), including the two proof tests |
| `npm run lint` | ESLint plus TypeScript type checks for server and web |
| `npm run build` | Builds the server (`server/dist`) and web app (`web/dist`) |
| `npm run reset` | Deletes the local database so the next start reseeds it |

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `RESERVATION_MINUTES` | `5` | How long a reservation holds its units |
| `API_PORT` | `3001` | API server port (the Vite proxy uses it too) |
| `DB_PATH` | `data/dropvault.db` | SQLite file, relative to `server/` (`:memory:` for no persistence) |
| `SWEEP_SECONDS` | `5` | How often the background sweeper releases expired holds |
| `WEBHOOK_URL` | `http://localhost:$API_PORT/api/webhooks/payments` | Where the mock provider sends webhooks |

## API

| Method and path | Auth | Purpose |
|---|---|---|
| `POST /api/login` | – | `{ username, password }` → `{ token, player }` |
| `POST /api/logout` | Bearer | End the session |
| `GET /api/me` | Bearer | Current player |
| `GET /api/meta` | – | Games, categories, hold minutes, server time |
| `GET /api/offers` | – | Query: `search`, `game`, `category`, `opensFrom`, `opensTo` (epoch ms), `live=true` |
| `POST /api/reservations` | Bearer | `{ offerId, quantity: 1-3 }` → reservation and `paymentUrl` |
| `GET /api/reservations/:id` | Bearer | Own reservation with status and order status |
| `GET /api/purchases` | Bearer | Own orders: offer, quantity, time, status |
| `POST /api/webhooks/payments` | – | Provider webhook `{ eventId, reservationId, status: succeeded \| failed }` |
| `GET /provider/pay/:reservationId` | – | Mock provider pay page (succeed / fail, optional double delivery) |

## Layout

- `server/`: Node + TypeScript, Express, SQLite via `node:sqlite`
  - `src/inventory.ts`: reserve, expiry and webhook logic (the core)
  - `src/mock-provider.ts`: fake payment provider (pay page + webhook delivery over HTTP)
  - `test/no-oversell.test.ts`, `test/expiry-and-webhook.test.ts`: the two required proof tests
- `web/`: React + TypeScript, Vite, Mantine UI components

## What was cut

Kept out to stay inside the time box. The inventory rules are not affected by any of these.

- **Webhook signature check** (optional in the brief): the webhook endpoint trusts any well-formed request. A real provider's signed payload (HMAC over the body) would be checked before the transaction.
- **Real refunds:** a late payment for units that were resold is recorded as `refund_required`; nothing is actually refunded.
- **Postgres adapter:** the SQL and the `Db` interface are written for Postgres, but only the SQLite adapter exists, and the 200-parallel test runs on SQLite (see DECISIONS.md, decision 1).
- **One hold per player** is only a UI rule. The server accepts several holds per player; a per-player limit (optional in the brief) is not enforced.
- **Live stock push:** the offer list polls every 5 seconds instead of using SSE or WebSockets.
- **Sessions:** tokens never expire and are kept in `localStorage`. There is no registration, password reset or rate limiting.
- **Mock provider state** (which pay pages were used) is in memory and lost on restart. Reservations and orders are in the database and are not affected.
- **Frontend tests:** the UI was checked by hand in a browser; automated tests cover the server only.
- **Optional extras:** QR receipt, admin page, caching notes for a live drop.
- **Production serving:** `npm run build` produces both apps, but there is no single production server that serves `web/dist` together with the API. The demo runs with `npm run dev`.

## Disclosure

_To be filled in by the author:_ whether any scoring criteria or review notes were seen before or during the task.
