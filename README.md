# DropVault Lite

A small store for limited in-game offer drops: players reserve units for a short window, and a purchase is confirmed only by the payment provider's webhook.

> Work in progress: the inventory core and its tests are done; the API, mock payment provider and UI come next.

## Run it

Requires Node 22.13 or later (uses the built-in `node:sqlite`, so there is no native build step).

```bash
npm ci
npm run dev
```

- Web: http://localhost:5173
- API: http://localhost:3001 (proxied from the web app under `/api`)

## Other commands

| Command | What it does |
|---|---|
| `npm run test` | Server tests (Vitest) |
| `npm run lint` | ESLint plus TypeScript type checks for server and web |
| `npm run build` | Builds the server (`server/dist`) and web app (`web/dist`) |

## Layout

- `server/`: Node + TypeScript, Express, SQLite via `node:sqlite`
- `web/`: React + TypeScript, Vite

## Test logins

_To be added with the seed data._

## What was cut

_To be filled in before submission._
