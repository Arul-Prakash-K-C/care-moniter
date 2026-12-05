# Status

## Phase 1: foundation (done, 2026-12-05)

The base the five area agents build on. Nothing product-specific is built yet: every `/app/*` page is a "Not built yet" placeholder that its area agent replaces.

What works:

- SvelteKit 2 + Svelte 5 (runes) + TypeScript strict, Vite 8, adapter-vercel (`bom1`), Tailwind 4 + forms + DaisyUI 5, Lucide icons, Prettier + ESLint as in SymphoCare.
- All dependencies installed. **Area agents must not add any.**
- Database: Drizzle on Neon `Pool` in production, PGlite when `DATABASE_URL` starts with `pglite:` (`pglite:memory`, `pglite:./.data/db`). One migration, `drizzle/0000_init.sql`, creates every table in MASTER_PROMPT section 6 plus `care_rate_limit` and the Better Auth tables, and enables RLS on all of them (no policies).
- Auth: Better Auth with the phone-number plugin. OTP sign-in creates the user on first verification. WhatsApp delivery when `META_WHATSAPP_*` is set. With `DEMO_MODE=true`, the demo phones `+919000000001` and `+919000000002` accept code `246810`. Any other phone fails with "OTP delivery not configured". Sessions last 30 days.
- `hooks.server.ts`: request id, session → `locals.user` / `locals.session`, `/app/**` redirects to `/sign-in?next=…`, and security headers. CSP comes from `kit.csp` in `svelte.config.js`. `/s/**` and `/e/**` get `no-referrer`, `noindex` and `no-store`.
- Access control: `capabilities.ts` and `access.ts`, with an integration test covering every capability against owner, contributor, removed member, member of another circle and signed-out users.
- App shell: bottom tab bar under 1024 px (Home, Records, Brief, Share, More sheet) and a sidebar at 1024 px and up. Landing page, sign-in (phone → OTP), and `/api/health`.
- Ops: `vercel.json` (region and a 5-minute cron), `.github/workflows/ci.yml`, `playwright.config.ts` (`phone` 390×844 and `laptop` 1366×768 projects) and `tests/e2e/smoke.spec.ts`.

Verified: `npm run check`, `npm run lint`, `npm run test:unit`, `npm run test:integration` and `npm run build` all pass. The e2e smoke test is **written but not run** (out of scope for phase 1); phase 3 runs it.

## Phase 3: integration (done, 2026-12-05)

The five phase-2 areas are joined into one product, with synthetic data, an access matrix and the end-to-end demo path.

What was added:

- **Synthetic dataset**: `scripts/synthetic/records.ts` is the single source for 22 watermarked PDFs ("SYNTHETIC — NOT A REAL RECORD") and their expected extraction. `npm run synthetic:generate` writes `synthetic/*.pdf` (gitignored) and `scripts/seed-facts.json` (committed, validated against `seedFacts`, prettier-formatted). Hospital A discharge summary (3 pages) and CT, six GP Clinic B prescriptions (one smudged line → `unreadable`; glimepiride added in Apr 2026), three Neurologist C notes (sulfa allergy; one without a follow-up line), five Lab D reports (HbA1c ending 7.4% on 2 Oct 2026, lipids, creatinine/eGFR, CBC), three pharmacy bills, two physiotherapy notes and one Tamil advice page.
- **Simulated ABDM bundle**: `scripts/simulated-abdm-bundle.json` (two documents), validated by `tests/integration/synthetic-data.test.ts`.
- **Seed**: `npm run db:seed [-- --skip=<key>,…]` (`scripts/seed.ts` loads `scripts/seed-demo.ts` through a Vite SSR loader so it can reuse `$lib` services and `$env`). It creates Priya `+919000000001` (owner), Karthik `+919000000002` (contributor), the circle, patient S. Raman, guardian consent, and uploads every record through `createUploadedDocument` + `processDocument` in demo fallback (it forces `DOCUMENT_INTELLIGENCE_PROVIDER=unavailable` and `DEMO_MODE=true` for its own process). Idempotent: an existing demo circle is left untouched.
- **Access matrix**: `tests/integration/rbac-matrix.test.ts` discovers every `+page.server.ts` load and action and every `+server.ts` method under `/app`, `/api`, `/s` and `/e` with `import.meta.glob`; a route without an entry fails. Actors: owner, contributor, removed member, another circle's owner (given circle A's resource ids where the route takes one), signed out, cron bearer, share session / no session / signed-in owner without a share session / expired / revoked share, and current / rotated / disabled / unknown card tokens. Expected outcomes come from MASTER_PROMPT sections 5, 9 and 10.
- **End-to-end**: `tests/e2e/demo-path.spec.ts` runs the section 14 demo path and a navigation sweep on `phone` and `laptop`. The Playwright web server deletes `.data/e2e-db`, migrates, seeds without the discharge summary (the test uploads it) and forces the demo fallback (no AI or Sarvam calls).
- **README**: setup, environment variables, demo accounts, demo script, functional vs simulated.

Cross-area fixes made in phase 3:

- `export.ts` used its own `renderBriefPdf`; it now uses the brief area's `brief/brief-pdf.ts` (one-page A4 with the demo watermark).
- `/app/documents/[id]` now opens the page named by `?page=N` (the source links from records and the brief).
- `/app/+layout.server.ts` activates pending invites for a user with no circle on any `/app` route and reloads the same URL, so an invited contributor lands in the circle wherever they enter.
- Spec-vs-code (found by the matrix): `/app` home load returned `{ home: null }` without an access check for users with no active membership; it now uses `requireOwnCircle` (404, the layout still sends them to onboarding). The document "Try again" action answered another circle's document id with 409; it now returns 404. The two area tests that encoded the old behaviour were updated.
- The three "current circle" helpers (`currentCircleId` in circles.ts and home.ts, `requireMyCircle` in documents.ts, `requireOwnCircle` in brief/circle.ts and home.ts) all resolve through `getActiveMembership` and 404 a removed member, so they were left as they are.

Known issues and next steps:

- shortcut: pdf-lib has no custom-font support without `@pdf-lib/fontkit` (not installed), so Caveat and Noto Sans Tamil are **not** embedded: prescriptions use Times Bold Italic as the handwriting stand-in and the Tamil page is transliterated. Add fontkit and the OFL fonts under `scripts/fonts/` to fix.
- `encounterGaps` exists twice (`completeness.ts` for the pipeline, `timeline.ts` for record views) with different inputs; merge when either changes.
- The demo path types the voice-note transcript; recording needs a microphone and a Sarvam key and is not automated.
- **`tests/e2e/demo-path.spec.ts` does not pass yet** (smoke and email sign-in pass). On the laptop project it gets through upload, review, "Taking today?", the voice note, the PDF, creating the share and opening the link, then fails at step 9: no `role="alert"` with "Wrong PIN" after the wrong PIN. On the phone project the sign-in sometimes stays on `/sign-in` and the navigation sweep hits `net::ERR_ABORTED` on a redirecting page. Fix these before calling M10 done.
- Phase 4 (independent security review) is next.

## Contracts (paths and signatures other agents rely on)

| Path                                                              | Export                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/types/care.ts`                                           | `careDocumentType`, `providerKind`, `factKind` (includes `unreadable`), the per-kind value schemas (`medicationValue`, `labResultValue`, …, `unreadableValue`, `factValueSchemas`), `extractedFact`, `careExtraction` / `CareExtraction`, `seedFacts` / `SeedFacts`, `factRef` / `FactRef { documentId, pageNo, factId? }`, `briefLine` / `BriefLine { text, verification: 'verified' \| 'auto', source?, emphasis?: 'alert' }`, `emergencyBrief` / `EmergencyBrief`, `BRIEF_NOTICE` |
| `src/lib/server/db/index.ts`                                      | `getDb(): Database`, `setDbForTests(db)`, `type Database`                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `src/lib/server/db/connection.ts`                                 | `createDb(url)`, `migrateDb(db, folder?)`, `closeDb(db)`                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `src/lib/server/db/schema/care.ts`                                | Every `care*` table, plus `memberRoles`, `memberStatuses`, `shareScopes`, `factVerifications` and their types                                                                                                                                                                                                                                                                                                                                                                        |
| `src/lib/server/care/capabilities.ts`                             | `capabilities`, `type Capability`, `can(role, capability, ctx?: { shareScope })`                                                                                                                                                                                                                                                                                                                                                                                                     |
| `src/lib/server/care/access.ts`                                   | `requireCircleAccess(event, circleId, capability, ctx?) → { userId, circleId, role }` (401 signed out, 404 not an active member, 403 role lacks the capability); `getActiveMembership(db, userId) → { circleId, role } \| null`                                                                                                                                                                                                                                                      |
| `src/lib/server/care/rate-limit.ts`                               | `hit(db, key, limit, windowSeconds, now?) → { allowed, remaining }`                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/lib/server/care/alerts.ts`                                   | `sendAlert(db, circleId, kind, text, throttleKey?) → { sent, channel? }`. The text must never contain health content.                                                                                                                                                                                                                                                                                                                                                                |
| `src/lib/server/care/brief/build-brief.ts`                        | `buildEmergencyBrief(db, circleId): Promise<EmergencyBrief>` (stub: header and allergy status only), `ageFrom(dob, now?)`                                                                                                                                                                                                                                                                                                                                                            |
| `src/lib/components/brief/BriefView.svelte`                       | Props `{ brief: EmergencyBrief; sourceHref: (ref: FactRef) => string \| null; lang: 'en' \| 'ta' }`                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/lib/server/auth/index.ts`                                    | `getAuth()`, `requireRecentVerification(event, now?)` (throws `AppError` with `details.reason === 'reverify'` if the last OTP was more than 10 minutes ago), `DEMO_PHONES`, `DEMO_OTP`, `placeholderEmail`                                                                                                                                                                                                                                                                           |
| `src/lib/server/audit/index.ts`                                   | `recordAuditEvent(db, { action, actorId?, circleId?, resourceType?, resourceId?, requestId?, metadata? })`, `sanitizeAuditMetadata`                                                                                                                                                                                                                                                                                                                                                  |
| `src/lib/server/integrations/storage.ts`                          | `getObjectStorageProvider()` (S3, or local disk under `.data/storage` outside production), `storageBucket()`, `careStorageKey(circleId, documentId, pageNo, ext)`, `SIGNED_URL_SECONDS` (300). Local disk has **no signed URLs**: `createAuthorizedDownload` returns `signed_url_unsupported`, so serve bytes through an endpoint that re-checks access.                                                                                                                             |
| `src/lib/server/integrations/meta-whatsapp.ts`                    | `sendWhatsAppTemplate('otp' \| 'alert', e164, variables)`                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `src/lib/server/integrations/sarvam.ts`                           | `transcribeAudioFile(apiKey, filePath, options)`, `cleanKeyterms`, `SarvamJobError`                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/lib/server/files/validation.ts`                              | `validateUpload(file)`, `normalizeFilename`, `extensionOf`, `allowedUploadTypes`                                                                                                                                                                                                                                                                                                                                                                                                     |
| `src/lib/server/files/filename-hints.ts`                          | `parseFilenameMetadata(filename)` (hints only, not authoritative)                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `src/lib/server/document-intelligence/provider.ts`                | `getDocumentIntelligenceProvider()`, with `extractText`, `classifyDocument`, `extractStructuredData` and `extractCareFacts`. `extractCareFacts` returns `not_implemented` on Gemini until the pipeline agent fills it in.                                                                                                                                                                                                                                                            |
| `src/lib/server/document-intelligence/document-text-extractor.ts` | `extractComparisonDocumentText(source, deps)` (PDF text layer, then cached OCR, then live OCR)                                                                                                                                                                                                                                                                                                                                                                                       |
| `src/lib/server/config/env.ts`                                    | `getServerEnv()`, `isDemoMode()`, `hasWhatsAppConfiguration()`                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `src/lib/server/json-endpoint.ts`                                 | `circleJson(event, circleId, capability, work)` for JSON endpoints                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/lib/i18n/index.ts`                                           | `t(dict, key, lang)`, `getLang(event)`, `type Dict`, `type Lang`. Area strings go in `src/lib/i18n/<area>.ts`. Shell strings are in `common.ts`.                                                                                                                                                                                                                                                                                                                                     |
| `src/routes/app/+layout.server.ts`                                | Layout data `{ user: { id, phone }, circleId, role, lang }`. This is for navigation only; pages still call `requireCircleAccess`.                                                                                                                                                                                                                                                                                                                                                    |
| `src/lib/components/ui/*`, `src/lib/components/data-table`        | Button, Card, Modal, Drawer, Tabs, LoadingState, ErrorState, PageHeader, PageContainer, PageBackLink, and the data-table set                                                                                                                                                                                                                                                                                                                                                         |
| `src/lib/server/care/shares.ts`                                   | `createShare(db, access, { scope, expiry, label }, requestId?)` → `{ share, token, pin }` (token and PIN returned once; stored as SHA-256 / scrypt), `revokeShare`, `listShares`, `listShareAccess`, `shareStatus`, `findShareByToken(db, token)` → `missing` / `gone` / `{ share }`, `submitPin`, `createSessionValue`, `hasValidSession`, `sessionCookieOptions`, `SHARE_COOKIE`, `loadSnapshot`, `sharePageIds`, `shareablePage`, `logShareAccess`, `requestMeta`                 |
| `src/lib/server/care/note-back.ts`                                | `addNoteBack(db, share, { text, authorLabel }, file \| null, meta)`, `noteBackInput`: stores a `clinician_note_back` document with status `needs_review`                                                                                                                                                                                                                                                                                                                             |
| `src/lib/server/care/brief/brief-pdf.ts`                          | `renderBriefPdf(brief, { qrUrl?, demo })` (one A4 page, QR to a share link), `renderWalletCardPdf(snapshot, cardUrl, { demo })`, `pdfSafe`. Export and `/app/brief/pdf` both use it                                                                                                                                                                                                                                                                                                  |
| `src/lib/server/care/brief/circle.ts`                             | `requireOwnCircle(event, capability)`: the caller's circle through `getActiveMembership` + `requireCircleAccess`                                                                                                                                                                                                                                                                                                                                                                     |
| `src/lib/server/care/emergency-card.ts`, `/e/[token]`             | `saveCard(db, actor, fields)` → `{ token \| null }` (a token only for a new card), `rotateCard(db, actor, { enable? })` → `{ token }`, `disableCard`, `getCard`, `isCurrentCardToken`, `openCard(db, token, meta)` (logs the view, alerts at most every 10 minutes), `recentCardViews`, `cardFields`. `/e/<token>`: no PIN; disabled, rotated and unknown tokens all 404; 30 requests per minute per IP                                                                              |
| `src/lib/server/care/voice-notes.ts`                              | `transcribeVoiceNote(file, language)` (Sarvam), `isTranscriptionConfigured()`, `voiceNoteInput()`, `saveVoiceNote(db, actor, input)`, `latestVoiceNote(db, circleId)`, `toIstLocal`, `parseIstLocal`                                                                                                                                                                                                                                                                                 |
| `src/lib/server/care/documents.ts`                                | `requireMyCircle(event, capability)`, `createUploadedDocument(db, access, { files, title?, source })` → `{ documentId, duplicateOf }` (stores pages and queues a job), `listDocuments`, `getDocumentDetail`, `listReviewQueue(db, circleId)`, `reviewFact`, `loadSimulatedAbdmBundle`, `importSimulatedAbdm`                                                                                                                                                                         |
| `src/lib/server/care/processing.ts`                               | `processDocument(db, documentId, deps?)` (inline, after upload), `processPendingJobs(db, { limit?, now? })` (cron), `requeueDocument`, `usesDemoFacts`, `loadSeedFacts`, `findSeedEntry`                                                                                                                                                                                                                                                                                             |
| `src/lib/server/care/completeness.ts`                             | `computeCompleteness(kinds)`, `encounterGaps(encounter)`                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `src/lib/server/care/{circles,members,consent,export,delete}.ts`  | `createCircleWithPatient(db, userId, input)`, `onboardingSchema`, `currentCircleId`, `formValues`, `runFormAction`; `inviteMember`, `activatePendingInvites(db, userId, phone)`, `removeMember`, `listMembers`, `hashPhone`; `recordGuardianConsent`, `startPatientOtp`, `completePatientOtp`, `withdrawConsent` (revokes shares, disables the card), `hasGrantedConsent`; `buildCircleExport`, `createZip`; `deleteCircle`                                                          |

## Writing tests

- Unit tests (pure logic): `tests/unit/**/*.test.ts`, run with `npm run test:unit`.
- Integration tests (PGlite, services, actions, loads): `tests/integration/**/*.test.ts`, run with `npm run test:integration`. Each file gets its own in-memory database.
- `npm test` runs both.

```ts
import { beforeAll, expect, it } from 'vitest';
import { createTestDb } from '../helpers/db';
import { fakeEvent } from '../helpers/event';
import {
	createCircle,
	createUser,
	addMember,
	createDocument,
	createFact
} from '../helpers/factories';
import { load } from '../../src/routes/app/medicines/+page.server';

let db, owner, circleId;
beforeAll(async () => {
	db = await createTestDb(); // migrated PGlite, also installed as getDb()
	owner = await createUser(db);
	circleId = (await createCircle(db, owner.id)).circle.id; // patient + granted consent
});

it('lists medicines for the owner', async () => {
	const { document } = await createDocument(db, circleId, { pages: 2 });
	await createFact(db, circleId, document.id, { kind: 'medication' });
	const data = await load(
		fakeEvent({ user: { id: owner.id }, params: { id: document.id } }) as never
	);
	expect(data).toBeTruthy();
});
```

`fakeEvent({ user?, sessionCreatedAt?, cookies?, params?, url?, formData?, method?, headers? })` returns a `RequestEvent`. Its cookie jar persists across calls when you reuse the same event, which is useful for share-session cookies. To test Better Auth itself, see `tests/integration/auth-otp.test.ts` (`vi.stubEnv` before importing `$lib/server/auth`).

### Seed facts rule (demo fallback)

Seed facts are used only when the provider is `unavailable` **and** `DEMO_MODE=true`. A document matches the entry whose key, lowercased and without a `.pdf`/`.jpg`/`.jpeg`/`.png`/`.webp` extension, equals the document title treated the same way. Facts on pages beyond the document's page count are dropped. The file is read from `path.resolve('scripts/seed-facts.json')` and validated against `seedFacts`. The seed creates each document with title = key without extension and processes it with `processDocument`.

### Environment in tests

`vi.stubEnv` does not override `.env` here (SvelteKit inlines `$env/dynamic/private` when Vite starts), and `.env` sets `DOCUMENT_INTELLIGENCE_PROVIDER=gemini`. Tests must use `vi.mock('$env/dynamic/private', () => ({ env: { ... } }))`. The same applies to scripts: process environment variables set before Vite starts do override `.env`.

## Running locally

```
cp .env.example .env          # set BETTER_AUTH_SECRET (32+ chars)
npm run db:migrate            # PGlite on disk at .data/db; run while the dev server is stopped
npm run dev                   # sign in with +919000000001 / 246810
```

## Known shortcuts and notes for area agents

- **Vercel Cron sends `GET`** with `Authorization: Bearer $CRON_SECRET`. `/api/jobs/process` must export `GET`, and `POST` too if you like. The build warns until the pipeline agent adds the route.
- `getActiveMembership` takes the oldest active membership (one circle per user in the MVP).
- `care_rate_limit` windows are never cleaned up; add a cleanup to the cron job if needed.
- PGlite is single-process. Stop the dev server before running `db:migrate` against `.data/db`.
- The e2e web server uses `vite dev`, not `vite preview`, because preview runs with `NODE_ENV=production`, and env validation refuses PGlite and `DEMO_MODE` there.
- Contributor `share.create` is allowed only for `shareScope: 'brief'` (the emergency brief without source documents), which is how "emergency only" is read.
- Schema additions beyond MASTER_PROMPT section 6: `care_patient.pinned_tests` (pinned tests for the brief), `care_fact.original_value` (the extracted value kept when an owner corrects it), `care_alert.message` (the in-app alert text), `care_share_access.event` value `reviewed` ("Mark reviewed"), and `care_audit_event.request_id`. `care_audit_event.circle_id` is nullable (`ON DELETE SET NULL`) so content-free audit rows survive circle deletion. `care_document_page` and `care_processing_job` also carry `circle_id`.
- `unpdf` was added to the dependencies because `document-text-extractor.ts` needs it for the PDF text layer.
- Better Auth rate limiting (10 requests per minute on phone-number routes) is off in `vite dev`, as in SymphoCare.

## Email sign-in (2026-12-05)

- Sign in by phone or email: Better Auth `emailOTP` plugin (6 digits, 5 minutes, 5 attempts, 10 requests per minute like phone). The account is created on first verification. Codes go out through `src/lib/server/integrations/resend.ts` (Resend REST API, built-in fetch). A failed send returns 502 and leaves no usable code.
- `DEMO_MODE`: `priya@example.com` and `karthik@example.com` accept `246810` and nothing is sent. They are separate accounts from the phone users (no account linking), so they land on onboarding.
- Invites by phone or email. Migration `drizzle/0001_email_invites.sql` adds `care_circle_member.invited_email_hash` (HMAC of the lowercased email). **Run `npm run db:migrate` on production.**
- Alerts: WhatsApp for a phone owner when configured, else email when Resend is configured, else in-app. The throttle is unchanged.
- Env: `RESEND_API_KEY` and `EMAIL_FROM` set together; production refuses to start without Resend or WhatsApp (with the OTP template).
- Export and delete re-verification works for email accounts (code by email).

## 2026-12-05: two-patient demo family, demo deployment, patient switcher

- Phone rule everywhere (sign-in, invites, patient consent, emergency contact): exactly 10 digits, or +91 and 10 digits; spaces and dashes ignored (`toE164`, `PHONE_ERROR` in `src/lib/safe-next.ts`), checked on the client and the server.
- `DEMO_MODE`: every valid phone signs in with 246810 (not only the demo phones). `ALLOW_DEMO_DEPLOYMENT=true` lets a production build run with `DEMO_MODE` and no sign-in channel; a demo banner shows on every page. Empty env flags count as false.
- Several patients per person: `circle` cookie (a selector only; `getActiveMembership` re-checks membership and falls back to the oldest), `POST /app/switch` (404 for non-members), patient switcher in the app shell, "Add another patient" (`/app/onboarding?new=1`). Pending invites are activated on every shell load. Shortcut: at most 5 circles per user (`MAX_CIRCLES_PER_USER`).
- Seed facts and the simulated ABDM bundle are imported as JSON modules, so the demo fallback works on Vercel.
- Seed: two patients (S. Raman, 22 documents; R. Lakshmi, 12), five people, known share PINs 2468 and 1357, `--reset-demo`. Details: [DEMO_DATA.md](DEMO_DATA.md). Tests: `tests/integration/seed-demo.test.ts`, `circle-switch.test.ts`, `auth-otp-live.test.ts`, `tests/e2e/patients-and-demo.spec.ts`.
- Known limits: share PINs are 4 digits; share links last at most 7 days, so reseed before each demo; a user cannot confirm patient consent by a code sent to their own number.
- No migration.

## Phase 4: security review and fixes (2026-12-05)

- Review against MASTER_PROMPT section 15: no critical findings.
- Fixed, each with a test:
  - consent is required before upload and the simulated ABDM import;
  - the emergency card can't be saved or enabled without consent, and `/e` returns not found once consent is withdrawn;
  - share PIN attempts are reserved in one atomic update, and a link is revoked after 15 wrong PINs in total;
  - alerts no longer include the free-text share label, only the time the link was created;
  - `safeNext` rejects control characters and requires the same origin;
  - inviting or removing a member needs a code sign-in within the last 10 minutes (inline re-verify on the circle page);
  - `/e` rate-limit key is the keyed IP hash;
  - file responses send `content-security-policy: sandbox; default-src 'none'`.
- Fixed by the e2e work: `pattern="[0-9]{4}"` in Svelte markup compiled to `[0-9]4`, so the clinician PIN form only submitted PINs ending in 4. It is now `pattern={'[0-9]{4}'}`, and likewise for the 6-digit code fields.
- Open:
  - no per-number limit on OTP sends (Better Auth limits per IP only);
  - no rate limit on opening `/s/<token>`;
  - a saved voice-note transcript is labelled "Family-verified" even if it was not edited;
  - in `DEMO_MODE` any valid phone signs in with the demo code, so a public demo deployment is open to sign-up.
- e2e:
  - `vite.config.ts` pre-bundles client dependencies, so Vite does not re-optimise and reload pages mid-run;
  - Playwright never reuses a running server;
  - the e2e database is `.data/e2e-db-<port>`;
  - set `E2E_PORT` to run beside a dev server already on 4173.
- Results on 2026-12-05:

  | Check            | Result                |
  | ---------------- | --------------------- |
  | check            | pass                  |
  | lint             | pass                  |
  | test:unit        | 78                    |
  | test:integration | 303                   |
  | build            | pass                  |
  | test:e2e         | 18/18, twice in a row |
