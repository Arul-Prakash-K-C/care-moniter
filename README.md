# CareThread

A phone-first app for family caregivers: turn paper and digital records from several providers into a checked, source-linked history, and hand a clinician a one-screen Emergency Visit Brief through a QR code or link with a PIN. Built for AITHON '26 (Coimbatore), problem "Personal Medical History Access Across Providers".

Status: MVP built (phase 3 integration done). Current state, contracts and known issues: [docs/STATUS.md](docs/STATUS.md).

- Product plan: [docs/PLAN.md](docs/PLAN.md) (visual version: [docs/plan-site.html](docs/plan-site.html))
- Build spec and agent prompt: [MASTER_PROMPT.md](MASTER_PROMPT.md)
- Agent rules: [AGENTS.md](AGENTS.md)

All demo data is synthetic. CareThread gives no diagnosis or treatment advice.

## Setup

Node 22. No external services are needed for local development or the demo.

```
npm install
cp .env.example .env          # set BETTER_AUTH_SECRET (32+ random characters)
npm run synthetic:generate    # optional: writes the synthetic PDFs to synthetic/
npm run db:migrate            # PGlite on disk at .data/db
npm run db:seed               # demo family: two patients, five people (docs/DEMO_DATA.md)
npm run dev                   # http://localhost:5173
```

PGlite allows one process at a time: stop `npm run dev` before `db:migrate` or `db:seed`. The seed always reads documents through the demo fallback (no AI calls, whatever `.env` says) and is idempotent: it leaves an existing demo family alone. `npm run db:seed -- --reset-demo` deletes the demo family (only circles owned by the demo phones) and seeds it again. `npm run db:seed -- --skip=<key>,<key>` leaves out synthetic records (the keys are the file names in `scripts/synthetic/records.ts`) so you can upload them live.

### Environment variables

| Variable                                                                          | Needed for                           | Notes                                                                                                   |
| --------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                                    | always                               | `pglite:./.data/db` locally, `pglite:memory` in tests, a Neon pooled URL in production                  |
| `BETTER_AUTH_SECRET`                                                              | always                               | 32+ characters; also keys phone hashes and share sessions                                               |
| `BETTER_AUTH_URL`, `PUBLIC_APP_URL`                                               | always                               | the app's origin                                                                                        |
| `DEMO_MODE`                                                                       | demo                                 | `true`: any valid mobile number signs in with 246810; seed facts when no AI provider is set             |
| `ALLOW_DEMO_DEPLOYMENT`                                                           | demo site                            | `true` lets a production build run with `DEMO_MODE`; shows a demo banner. Remove both before real users |
| `PROCESS_INLINE`                                                                  | uploads                              | `true`: read uploads in the request; the cron retries failures                                          |
| `CRON_SECRET`                                                                     | `/api/jobs/process`                  | Vercel Cron sends it as a Bearer token; without it the endpoint refuses                                 |
| `STORAGE_*`                                                                       | production                           | private S3-compatible bucket; unset outside production means local disk under `.data/storage`           |
| `DOCUMENT_INTELLIGENCE_PROVIDER`, `DOCUMENT_INTELLIGENCE_MODEL`, `GEMINI_API_KEY` | live extraction                      | `gemini` or `unavailable` (default). `unavailable` with `DEMO_MODE=true` uses `scripts/seed-facts.json` |
| `SARVAM_API_KEY`                                                                  | voice-note transcription             | without it the caregiver types the note                                                                 |
| `META_WHATSAPP_*`, `META_GRAPH_API_*`                                             | WhatsApp OTP and alerts              | without them alerts are in-app only and only the demo phones can sign in                                |
| `RESEND_API_KEY`, `EMAIL_FROM`                                                    | email sign-in codes and email alerts | set both or neither. Production needs Resend or WhatsApp configured, or it refuses to start             |

Accounts and keys for live AI and production: [docs/PREREQUISITES.md](docs/PREREQUISITES.md).

## Demo accounts

With `DEMO_MODE=true` and the seed loaded, sign in with the phone number and code `246810`. Full details, share links and PINs: [docs/DEMO_DATA.md](docs/DEMO_DATA.md).

| Person  | Phone        | S. Raman (64, father) | R. Lakshmi (58, mother)     |
| ------- | ------------ | --------------------- | --------------------------- |
| Priya   | `9000000001` | owner                 | owner                       |
| Karthik | `9000000002` | contributor           | contributor                 |
| Lakshmi | `9000000003` | contributor           | – (her consent is recorded) |
| Anitha  | `9000000004` | contributor           | –                           |
| Meena   | `9000000005` | –                     | invited (joins on sign-in)  |

In `DEMO_MODE` any other valid number also signs in with `246810` and lands on onboarding. Mobile numbers must be 10 digits, or +91 followed by 10 digits. `priya@example.com` and `karthik@example.com` accept `246810` on the **Email** tab (separate accounts with no circle). Clinicians and the emergency card need no account.

## Demo script (about three minutes)

1. Seed without the discharge summary and generate the PDF to upload: `npm run db:seed -- --skip=hospital-a-discharge-summary-2025-03`, `npm run synthetic:generate`, then `npm run dev`.
2. Sign in as Priya. **Scan records**, choose `synthetic/hospital-a-discharge-summary-2025-03.pdf`, **Upload and read**. Three pages are read and their facts appear beside the page.
3. **Review**: confirm two medicines. (One handwritten GP prescription has a smudged line; it is flagged as unreadable, never guessed.)
4. **Medicines**, "Taking today?": **Yes, taking** for clopidogrel.
5. **Brief**: type tonight's note (or record it when `SARVAM_API_KEY` is set), save it, **Download PDF**.
6. **Share**: label "Hospital E ER", **Brief and the source pages it cites**, **Create link**. Note the PIN.
7. On a second phone or a private window, open the link, enter a wrong PIN, then the right one. **Show source** on the clopidogrel line opens the original page. **Mark reviewed**, then **Send note**.
8. Back as Priya, **Share** shows the alert ("…brief was opened at…") and the access log. **Revoke**: the link now says "This link has expired" (HTTP 410).
9. **Emergency card**: **Create card**, **Open card**. No PIN, by design; every view is logged and alerts the owner.
10. **Metrics** compares paper and app timings for building the brief and finding five facts.

`npm run test:e2e` runs the same path on phone (390×844) and laptop (1366×768) sizes against a fresh, seeded database.

## Functional vs simulated

| Functional                                                         | Simulated                                                                                    |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Scan / upload, PDF text layer and OCR, extraction with citations   | ABDM / ABHA record pull: "Connect ABHA (demo)" loads `scripts/simulated-abdm-bundle.json`    |
| Review queue, timeline, medicines, labs, conditions, gaps          | Hospital EMR import (none assumed)                                                           |
| Emergency brief, PDF, emergency card (lock-screen PNG, wallet PDF) | SMS OTP: the fixed demo OTP unless WhatsApp is configured                                    |
| Share link + QR + PIN + expiry + revoke + access log               | WhatsApp forwarding and alerts (functional only with Meta credentials)                       |
| Clinician view with tap-to-source and note back                    | Hospital E itself (role-played)                                                              |
| Tamil voice-note transcription (Sarvam, with a key)                | Extraction without an AI key: pre-extracted facts from `scripts/seed-facts.json` (demo mode) |
| Task timer and metrics, export ZIP, delete circle                  | All patient data: synthetic, watermarked "SYNTHETIC — NOT A REAL RECORD"                     |

## Commands

`npm run dev` · `npm run check` · `npm run lint` · `npm run test:unit` · `npm run test:integration` · `npm run test:e2e` · `npm run build` · `npm run db:migrate` · `npm run db:seed` · `npm run synthetic:generate`

Shortcuts, contracts and testing notes for contributors are in [docs/STATUS.md](docs/STATUS.md).
