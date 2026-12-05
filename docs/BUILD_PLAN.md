# Build plan: multi-agent, ponytail style

This replaces the single-agent milestone order in `MASTER_PROMPT.md` section 12 for how the work is split. The product scope, data model and rules in `MASTER_PROMPT.md` and `docs/PLAN.md` are unchanged, except for the deltas in section 4 below.

## 1. Working rules for every agent (ponytail, full level)

- Read `AGENTS.md`, `MASTER_PROMPT.md` and this file first. Read the code you touch before writing.
- Build the smallest complete change: reuse what is in this repo first, then what SymphoCare already has, then the platform, then an installed dependency. Write new code last.
- No abstraction, option, wrapper or "for later" code nobody asked for.
- Finish every part your area needs: routes, server code, UI states, and tests.
- Never cut: validation at trust boundaries, access checks, error handling that prevents data loss, security, accessibility.
- A shortcut with a known limit gets a code comment: `shortcut: <the limit>, <when to upgrade>`.
- New non-trivial logic leaves a test.
- **Ownership:** only edit files in your area (section 3). If you need a change in a shared file, report it in your final message instead of editing.
- Do not add dependencies.
- Do not commit.
- End your final report with: what you built, how you verified it (commands and results), what you skipped, and the risks.

## 2. Phases

| Phase            | Agents        | Runs                        | Output                                                                                                                                                         |
| ---------------- | ------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Foundation    | 1             | Alone, first                | Scaffold, all dependencies, copied SymphoCare infrastructure, full schema and migration, auth, access control, test harness, app shell, shared types and stubs |
| 2. Product areas | 5             | In parallel, disjoint files | Circle and consent, documents and pipeline, record views, brief and emergency card, sharing and clinician view                                                 |
| 3. Integration   | 1             | After phase 2               | Synthetic data and seed, end-to-end tests on phone and laptop sizes, access-control matrix test across every route, fixes, README, STATUS, CI green            |
| 4. Review        | 1 (read-only) | After phase 3               | Independent security and access review; findings are fixed in a final pass                                                                                     |

## 3. Area ownership (phase 2)

| Agent        | Owns (create and edit)                                                                                                                                                                                                                                                                                   | Uses but must not edit                                                            |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **circle**   | `src/routes/app/onboarding/**`, `app/circle/**`, `app/consent/**`, `app/settings/**`; `src/lib/server/care/{circles,members,consent,export,delete}.ts`; `src/lib/i18n/circle.ts`; their tests                                                                                                            | schema, access, capabilities, shell                                               |
| **pipeline** | `src/routes/app/upload/**`, `app/documents/**`, `app/review/**`, `src/routes/api/files/**`, `src/routes/api/jobs/**`; `src/lib/server/care/{documents,processing,extraction-mapper,normalise,completeness}.ts`; `extractCareFacts` in `document-intelligence/*`; `src/lib/i18n/pipeline.ts`; their tests | schema, storage, access                                                           |
| **records**  | `src/routes/app/+page.*` (home), `app/timeline/**`, `app/medicines/**`, `app/labs/**`, `app/conditions/**`; `src/lib/server/care/{medications,conditions,labs,lab-trends,timeline,home}.ts`; `src/lib/i18n/records.ts`; their tests                                                                      | schema, access                                                                    |
| **brief**    | `src/routes/app/brief/**`, `app/emergency-card/**`, `src/routes/e/**`; `src/lib/server/care/brief/**`, `care/emergency-card.ts`, `care/voice-notes.ts`; `src/lib/components/brief/**` (improves the foundation's `BriefView`); `src/lib/i18n/brief.ts`; their tests                                      | schema, alerts, access                                                            |
| **share**    | `src/routes/app/share/**`, `src/routes/s/**`; `src/lib/server/care/{shares,note-back}.ts`; `src/lib/i18n/share.ts`; their tests                                                                                                                                                                          | `BriefView` (props contract only), `build-brief` (signature only), alerts, schema |

Contracts the foundation creates so the five agents never wait on each other:

- `src/lib/types/care.ts`: document types, fact value shapes (zod), `CareExtraction`, `EmergencyBrief`, `FactRef`.
- `src/lib/server/care/brief/build-brief.ts`: a stub with the final signature `buildEmergencyBrief(db, circleId): Promise<EmergencyBrief>` (the brief agent implements it).
- `src/lib/components/brief/BriefView.svelte`: a basic renderer with final props `{ brief, sourceHref, lang }` (the brief agent polishes it).
- `src/lib/server/care/alerts.ts`: `sendAlert(db, circleId, kind, text)` that sends WhatsApp when configured, otherwise stores an in-app alert, with a per-key throttle.
- `src/lib/server/care/access.ts` and `capabilities.ts`, `rate-limit.ts`, `audit` and the storage adapter.
- Test harness: `tests/helpers/db.ts` (a fresh migrated PGlite database), `tests/helpers/factories.ts`, `tests/helpers/event.ts` (a fake SvelteKit request event for a given user or share cookie).
- App shell: bottom tab bar on phones (Home, Records, Brief, Share, More) and a sidebar on laptops, with every route already in the navigation.

## 4. Deltas from `MASTER_PROMPT.md`

- **Database driver:** Neon serverless `Pool` in production; **PGlite** (`@electric-sql/pglite`, dev dependency) when `DATABASE_URL` starts with `pglite:` (`pglite:memory` for tests, `pglite:./.data/db` for local dev). Same Drizzle schema and migrations.
- **Storage:** S3 adapter in production. A local-disk adapter under `.data/storage` only when the bucket is not configured **and** `NODE_ENV !== 'production'`; production fails fast without a bucket.
- **Jobs:** no separate worker host. Uploads are processed inline after upload, and a Vercel Cron calls `GET /api/jobs/process` once a day at 21:30 UTC (03:00 IST; Vercel Hobby allows only daily crons, upgrade to Pro for every 5 minutes) with `Authorization: Bearer <CRON_SECRET>` (Vercel Cron sends GET, so the endpoint must export `GET`) to retry queued or failed jobs. `scripts/processing-worker.ts` is dropped.
- **Rate limits:** a `care_rate_limit` table (key, window start, count) with a fixed-window helper. It works on serverless with no extra service.
- **Health check:** `GET /api/health` reports database reachability and the build version, with no data.
- **CI:** `.github/workflows/ci.yml` runs check, lint, unit tests, integration tests (PGlite) and Playwright end-to-end tests (PGlite, local storage, `DEMO_MODE`).
- **Layouts:** phone first, 360–430 px; laptop at 1024 px and up with a sidebar and two-column pages (list and detail, record and source). Every page is tested at 390×844 and 1366×768 in Playwright.
- **Tests:**
  - Unit (pure logic).
  - Integration (services and form actions against PGlite, including every capability for owner, contributor, non-member and signed-out users).
  - End-to-end (the full demo path on phone and laptop sizes).
- **Roles stay as decided:** `owner` and `contributor` log in; clinician link and emergency card use tokens. No other roles.
- **Foundation outcomes (2026-12-05), binding for later phases:**
  - Contributor "emergency only" sharing means share scope `brief` (no source documents): `can('contributor', 'share.create', { shareScope: 'brief' })`. There is no separate `emergency` scope.
  - `unpdf` is installed for the PDF text layer.
  - The local storage adapter has no signed URLs: every file is streamed through an endpoint that re-checks access.
  - Re-verification for export, delete and role changes uses `requireRecentVerification(event)`, which checks the session's age.
  - The `/app/metrics` page and `/app` home belong to the **records** agent.
  - The contract list, test helpers and shortcuts are in `docs/STATUS.md`.
