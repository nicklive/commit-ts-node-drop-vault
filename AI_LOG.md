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

## Session 1: scaffold

4. > Start scaffold

   Decision: better-sqlite3 failed to build (npm 11 blocks its install script), so the server uses the built-in `node:sqlite` instead.
