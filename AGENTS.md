# AGENTS.md

Shared instructions for every AI coding agent on this repository (Claude Code reads it through `CLAUDE.md`).

## Start of every session

1. Read `docs/STATUS.md` (if it exists) for the current state, then the section of `MASTER_PROMPT.md` for the milestone you are on.
2. `docs/PLAN.md` is the product plan. `MASTER_PROMPT.md` is the build spec. `docs/BUILD_PLAN.md` splits the work across agents, sets the ponytail working rules and lists the spec deltas; it wins where they differ. `docs/PREREQUISITES.md` lists accounts and keys for live AI and production. Keep both current when a decision changes.
3. Check `git status` and respect work in progress.

## Rules

- CareThread is a separate product. SymphoCare (`C:\Users\ARUL PRAKASH\Desktop\Projects\Intern\SymphoCare`) is a read-only source of code to copy and adapt. Never edit it or touch its database.
- Four roles only: `owner` and `contributor` (logged in); clinician link and emergency card (token access, no account).
- No clinical advice: no diagnosis, treatment suggestions, interaction checks or judgements of values. Show what records say and where.
- Every circle-data read or write goes through `requireCircleAccess`. URL IDs are selectors, never authorisation.
- Never log PHI, phone numbers, OTPs, tokens, PINs, file names, transcripts or extracted text.
- Every new table enables row level security in the migration that creates it.
- Synthetic data only. Smallest safe change; no new dependencies without asking (the only planned one is `qrcode`).
- After each milestone, update `docs/STATUS.md`.

## Commands

`npm run dev` · `npm run check` · `npm run lint` · `npm run test:unit` · `npm run test:e2e` · `npm run build` · `npm run db:generate` · `npm run db:migrate` · `npm run db:seed` · `npm run synthetic:generate` · `npm run jobs:processing`
