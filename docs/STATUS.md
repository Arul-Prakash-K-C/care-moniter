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
