# AI log

The main prompts given to Claude Code, in order. Local setup steps (git identity) are left out for privacy.

## Session 1: planning

1. > Read CLAUDE.md and the candidate brief. Do not edit or add code yet. Create a checklist of the required behaviors, tests, and submission files. Then list the three required technical decisions I need to make, with reasonable options and trade-offs.

2. > Change some

   Decisions chosen:
   - Inventory: SQLite conditional update, with a strong commitment to Postgres compatibility
   - Expiry: lazy release plus sweeper
   - Late `succeeded` webhook: re-reserve, else refund

3. > start

4. > Start scaffold

   Decision: better-sqlite3 failed to build (npm 11 blocks its install script), so the server uses the built-in `node:sqlite` instead.

5. > how to run that config in one command?

6. > need to run and check ui and integration with BE

   Running the app found a port bug (API read the generic `PORT`); fixed by reading `API_PORT`.

7. > amend previous commit without changing message

8. > stop dev server and start work on the inventory core

   Result: schema with CHECK constraints, SQLite adapter behind a driver-neutral interface, controllable clock, reserve / lazy expiry / idempotent webhook, and the two proof tests. Each proof test was checked by breaking the code on purpose and confirming it fails.

9. > after each time you finish - run dev server for checking

10. > commit and proceed with the next step

    Result: HTTP API (login, offers with filters, reservations, My purchases, webhook), seed data (40 offers, 2 games, 2 players), mock payment provider with a pay page that delivers the webhook over HTTP, background sweeper. Checked in the browser: reserve, pay with double delivery, one confirmed order, other player sees nothing.
