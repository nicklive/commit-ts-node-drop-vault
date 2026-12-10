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

11. > Commit current changes. Before proceed with UI - prepare a plan based on the library Mantine.

12. > Adjust the plan

    Chose: layout as the first step; scope review.

13. > Change scope

    Answer in the dialog: "What about users?" (Claude explained the login-only player model from the brief.)

14. > Add test user's logins and passwords to the readme.md and add info component with the hint where to find credencials

15. > proceed with the implementation

    Result: step 1 (layout) with Mantine: app shell, header tabs, credentials hint in the header and login modal, filter bar, skeleton offer cards, reservation panel and My purchases table as placeholders. Checked in the browser at narrow and desktop widths, in dark and light mode.

16. > Yes, start step 2

    Result: API client with server-time sync, auth context with session restore from localStorage, working login modal, user menu with logout. Found in the browser: a revoked token showed "session ended" twice (two in-flight requests); fixed by reacting only to a 401 for the current token. Toasts moved to the bottom so they no longer cover the header tabs.

17. > Yes, start step 3

    Result: offer list from the API with search (debounced), game, category, opening date range and live-only filters; opening countdowns on server time; Reserve unlocks at zero; list refreshes every 5 s and right when the next drop opens. Checked in the browser: each filter, the empty state, and a drop opening (refetch 254 ms after opening). The React lint rule flagged setState in an effect; the fetch was restructured to set state only in promise callbacks.

18. > Yes, start step 4

    Result: reserve from offer cards, reservation panel with hold countdown and Pay, MockPay round trip, "waiting for payment confirmation" state that polls the server, and final states (confirmed, declined, expired, payment too late / refund). Checked in the browser: success with double delivery (one order), return URL without payment stays waiting until a webhook arrives, decline releases units, a 30-second hold expires and returns stock, and a late payment after the units were resold shows refund required.

19. > Yes, start step 5

    Result: My purchases table (offer, game, quantity, total, time, status badge with an explanation tooltip for refund required), loading skeleton, empty and logged-out states, refresh button. The page never sends a player id; the server returns only the logged-in player's orders. Checked in the browser: Alice sees her confirmed and refund-required orders, Bob sees only his own, logging out and back in swaps the rows, and the table scrolls on a phone-width screen.

20. > Yes, start step 6

    Result: end-to-end check on a freshly reset database. Checked in the browser: 40 offers across 2 games and 3 categories; a drop opened on its countdown and became reservable; an early reserve was refused by the server (409) and 4 units were refused (400); Alice bought 3 units with the webhook delivered three times and got one order; Bob reserved the last 2 units and declined, and the units went back to stock; Bob saw no purchases and got 404 on Alice's reservation. Fixed the header and the empty purchases state on phone-width screens. Finished README ("What was cut") and the DECISIONS.md AI workflow section.

21. > no disclosures. remove that section

    Result: removed the Disclosure placeholder from README.md.
