# Master prompt: build the CareThread MVP

Paste everything below the line into your AI coding agent (Claude Code, Codex, Antigravity) from the root of this repository. It is self-contained, but the agent must read `docs/PLAN.md` first.

---

## 0. Your job

You are building **CareThread**, the MVP for AITHON '26 ("Personal Medical History Access Across Providers"). It is a phone-first web app where a family caregiver turns paper and digital records from several providers into a checked, source-linked history, and hands a clinician a one-screen **Emergency Visit Brief** through a QR code or link with a PIN.

Before writing code:

1. Read `docs/PLAN.md` end to end. It is the agreed product plan; where this prompt and the plan disagree, this prompt wins on implementation detail and the plan wins on product scope.
2. Read `docs/BUILD_PLAN.md`. It splits the work across agents and overrides this prompt where it lists a delta (PGlite for local and test databases, a dev-only local storage adapter, Vercel Cron instead of a worker host, rate-limit table, health check, CI, phone and laptop layouts, the test layers). `docs/PREREQUISITES.md` lists the accounts and keys needed for live AI and production.
3. Read the SymphoCare files listed in section 3 before copying them. SymphoCare is at `C:\Users\ARUL PRAKASH\Desktop\Projects\Intern\SymphoCare`. **Treat it as read-only. Never edit, commit to, or run migrations against SymphoCare.**
4. Work milestone by milestone (section 12). At the end of each milestone run `npm run check`, `npm run lint` and `npm run test:unit`, fix failures, and write a short status entry in `docs/STATUS.md` (what works, what is simulated, what is next).
5. Do not commit or push unless the user asks. When they do, use small commits per milestone.

## 1. Fixed product decisions

- **One caregiver, one patient, several providers, one care moment: an emergency visit to a hospital that has never seen the patient.**
- **Four roles only:**
  - `owner`: whoever controls the record (the patient if able, or the caregiver acting for them). Logs in.
  - `contributor`: another family member or a home nurse. Logs in.
  - Clinician link: no account. Token link or QR + PIN.
  - Emergency card: no account, no PIN, minimal data.
- The patient is a **profile with a recorded consent**, not a login.
- There is no SymphoCare doctor role and no platform admin console. Doctors at any clinic use the clinician link.
- **Separate build:** own repository (this one), own Neon database, own Better Auth instance, own deployment. It shares no data or logins with SymphoCare. SymphoCare code is copied in and adapted.
- **No clinical advice, ever.**
  - No diagnosis, no treatment suggestions, no interaction checks, no triage scores, no "normal or abnormal" judgements of its own.
  - It shows what the records say, where they say it, and whether a family member checked it.
  - It refuses clinical questions.
- **Synthetic data only** in the demo. Every generated document carries a "SYNTHETIC – FOR DEMO" watermark.

## 2. Stack

Same stack as SymphoCare, pinned to the versions SymphoCare uses (read its `package.json`):

- SvelteKit 2, Svelte 5 (runes), TypeScript strict, Vite 8, `@sveltejs/adapter-vercel`.
- Tailwind CSS 4 with `@tailwindcss/forms`, DaisyUI 5, `@lucide/svelte` icons.
- Neon Postgres via `@neondatabase/serverless` (WebSocket `Pool`, because interactive transactions are needed), Drizzle ORM + drizzle-kit.
- Better Auth + `@better-auth/drizzle-adapter`, with the `phoneNumber` plugin (`better-auth/plugins`) for OTP sign-in.
- `zod` 4 for every input and every AI output.
- `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` (S3-compatible private bucket, India region).
- `sarvamai` for Tamil and English speech-to-text.
- `pdf-lib` for the printable brief and wallet card.
- The **only new dependency** is `qrcode` (plus `@types/qrcode`). Ask before adding anything else.
- Vitest for unit tests, Playwright for end-to-end tests. Prettier + ESLint configured like SymphoCare's (`prettier.config.js`, `eslint.config.js`).

Scripts in `package.json`: `dev`, `build`, `preview`, `check`, `lint`, `format`, `test:unit`, `test:e2e`, `db:generate`, `db:migrate`, `db:seed`, `synthetic:generate`, `jobs:processing`.

Environment (`.env.example`, validated with zod in `src/lib/server/config/env.ts`):

- `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `PUBLIC_APP_URL`.
- `STORAGE_*` (endpoint, region, bucket, access key, secret).
- `GEMINI_API_KEY` (optional), `DOCUMENT_INTELLIGENCE_PROVIDER` (`gemini` | `unavailable`).
- `SARVAM_API_KEY` (optional).
- `META_WHATSAPP_*` (optional).
- `DEMO_MODE` (`true` gives a fixed OTP for seeded demo accounts and loads pre-extracted facts when AI keys are absent).
- `PROCESS_INLINE` (`true` runs extraction in the request for the demo instead of the worker).

## 3. Reuse map: copy from SymphoCare, then adapt

Copy each file into the same relative path under this repo unless a target is given. Then remove the SymphoCare-specific imports listed. After copying, `grep -r "clinic\|Clinic\|smartFile\|abdm" src/lib/server` should only find deliberate leftovers.

| SymphoCare source (`src/lib/server/...`)                       | Target                            | Adapt                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `logging.ts`                                                   | same                              | Replace `clinicId`/`tenantId` with `circleId` in `SafeLogContext`. Keep the rule: identifiers only, never PHI.                                                                                                                                                                                                                                                                    |
| `errors.ts`, `http-errors.ts`, `json-endpoint.ts`              | same                              | Keep `AppError` and safe error mapping as is.                                                                                                                                                                                                                                                                                                                                     |
| `request-context.ts`                                           | same                              | Keep.                                                                                                                                                                                                                                                                                                                                                                             |
| `audit/index.ts`                                               | same                              | Point at the new `care_audit_event` table. Keep `sanitizeAuditMetadata` and `StructuredAuditSink`.                                                                                                                                                                                                                                                                                |
| `db/connection.ts`, `db/index.ts`                              | same                              | Import the new `schema/auth.ts` and `schema/care.ts` only. Keep the Neon pool resilience code.                                                                                                                                                                                                                                                                                    |
| `db/schema/auth.ts`                                            | same                              | Regenerate for Better Auth with the `phoneNumber` plugin (adds `phoneNumber`, `phoneNumberVerified` on `user`). Drop admin and username fields.                                                                                                                                                                                                                                   |
| `config/env.ts`                                                | same                              | Trim to the variables in section 2.                                                                                                                                                                                                                                                                                                                                               |
| `auth/index.ts`                                                | same                              | Keep lazy construction, `sveltekitCookies`, `databaseHooks` pattern, and safe logging. Remove `admin`, `username`, and staff and portal mail flows. Add `phoneNumber({ sendOTP })`: send through WhatsApp when configured; in `DEMO_MODE` accept the fixed code for seeded accounts only; never log the OTP. Session: 30 days, re-verify OTP for export, delete and role changes. |
| `integrations/index.ts`                                        | same                              | Keep the `IntegrationResult` types. Remove ABDM imports.                                                                                                                                                                                                                                                                                                                          |
| `integrations/secrets.ts`                                      | same                              | Keep.                                                                                                                                                                                                                                                                                                                                                                             |
| `integrations/storage.ts`                                      | same                              | Replace the `privateStorageKey` import with a local `careStorageKey(circleId, documentId, pageNo, ext)`. Keep signed URLs (5 minutes, inline disposition). Objects are never public.                                                                                                                                                                                              |
| `clinic/smart-files-validation.ts`                             | `files/validation.ts`             | Keep `normalizeFilename`, `extensionOf`, `validateSmartFileUpload` (rename to `validateUpload`: PDF, JPEG, PNG, WebP, 10 MB). Replace the document type enum with section 6's `careDocumentType`.                                                                                                                                                                                 |
| `integrations/sarvam.ts`                                       | same                              | Keep `transcribeAudioFile`, `cleanKeyterms`, `SarvamJobError`. Drop the chat functions unless used.                                                                                                                                                                                                                                                                               |
| `integrations/meta-whatsapp.ts`                                | same                              | Keep the send path. Add two templates: OTP, and "brief opened / card scanned" (no health content, patient initial only).                                                                                                                                                                                                                                                          |
| `document-intelligence/provider.ts`                            | same                              | Keep the interface (`extractText`, `classifyDocument`, `extractStructuredData`). Add `extractCareFacts(input, text) → CareExtraction` (section 7). Keep `UnavailableDocumentIntelligenceProvider`.                                                                                                                                                                                |
| `document-intelligence/gemini.ts`                              | same                              | Reuse its REST call, retry and zod validation pattern for `extractCareFacts`. Replace `smartFileDocumentTypeSchema` and `allowedSmartFileTypes` with the local equivalents. Keep or delete `compareDocuments` (not needed for the MVP); if you keep it, keep its helper files compiling.                                                                                          |
| `document-intelligence/document-text-extractor.ts`             | same                              | Keep as is: PDF text layer first, cached OCR second, live OCR last.                                                                                                                                                                                                                                                                                                               |
| `document-intelligence/document-comparison-trends.ts`          | `care/lab-trends.ts`              | Reuse the trend logic for repeated lab tests on the Labs page.                                                                                                                                                                                                                                                                                                                    |
| `patient-portal/file-parser.ts`                                | `files/filename-hints.ts`         | Keep for filename date and type hints (non-authoritative).                                                                                                                                                                                                                                                                                                                        |
| `patient-portal/consent.ts`                                    | read as reference                 | Copy its versioned consent pattern (policy version, status, granted and withdrawn timestamps) into `care/consent.ts`.                                                                                                                                                                                                                                                             |
| `clinic/medicine-master.ts` (`baselineMedicineMasterDataset`)  | `care/data/medicine-reference.ts` | Extract the static list only (brand → generic, strength). Used for name normalisation, never for advice.                                                                                                                                                                                                                                                                          |
| `clinic/investigation-starter-catalog.ts`                      | `care/data/test-aliases.ts`       | Extract test names and aliases for lab-name normalisation.                                                                                                                                                                                                                                                                                                                        |
| `clinic/comparison-report-pdf.ts`                              | read as reference                 | Follow its `pdf-lib` layout helpers for the brief PDF and wallet card.                                                                                                                                                                                                                                                                                                            |
| `scripts/document-processing-worker.ts` (repo root `scripts/`) | `scripts/processing-worker.ts`    | Same polling and lease pattern, pointed at `care_processing_job`.                                                                                                                                                                                                                                                                                                                 |

UI (`src/lib/components/...` and `src/routes/layout.css`):

| Source                                                                                                                                                                                                                                                           | Adapt                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `routes/layout.css`                                                                                                                                                                                                                                              | Copy the theme tokens (`--sc-ink #18312e`, `--sc-muted #71827b`, `--sc-border #dfe8e1`, `--sc-surface #ffffff`, `--sc-primary #0b766d`, background `#f5f7f3`) and the Manrope font. Add `--ct-alert #d4452e` for emergency items and gaps only. Remove clinic-specific classes. |
| `components/ui/button.svelte`, `card.svelte`, `modal.svelte`, `drawer.svelte`, `tabs.svelte`, `loading-state.svelte`, `error-state.svelte`, `page-header.svelte`, `page-container.svelte`, `page-back-link.svelte`, `external-link.svelte`, `time-picker.svelte` | Copy and strip clinic props.                                                                                                                                                                                                                                                    |
| `components/data-table/*`                                                                                                                                                                                                                                        | Copy for the documents, labs and access-log tables.                                                                                                                                                                                                                             |
| `components/auth/auth-shell.svelte`, `auth.css`                                                                                                                                                                                                                  | Base for the sign-in screen (phone + OTP instead of password).                                                                                                                                                                                                                  |
| `components/patient-shell.svelte`, `portal-sidebar.svelte`, `portal-shell.css`                                                                                                                                                                                   | Base for the family app shell: bottom tab bar on phones, sidebar on desktop.                                                                                                                                                                                                    |
| `components/ambient-listening-panel.svelte`                                                                                                                                                                                                                      | Reference for the voice-note recorder UI (record, stop, upload).                                                                                                                                                                                                                |

Tests to copy as patterns: `tests/security-rls-migrations.test.ts` (adapt to "every table in every migration enables RLS in the same migration").

## 4. Project structure

```
src/
  hooks.server.ts                 auth session, request id, security headers
  lib/
    components/                   copied UI + new: BriefView, FactLine, SourceViewer, QrCard, PinPad, Timer
    i18n/{en,ta}.ts               UI strings (caregiver screens in Tamil and English)
    server/
      auth/ audit/ config/ db/ files/ integrations/ document-intelligence/   (copied, section 3)
      care/
        access.ts                 requireCircleAccess(event, circleId, capability)
        capabilities.ts           role → capability matrix (section 5)
        circles.ts consent.ts patients.ts members.ts
        documents.ts processing.ts extraction-mapper.ts normalise.ts
        medications.ts conditions.ts labs.ts lab-trends.ts completeness.ts
        brief/{emergency-template.ts, build-brief.ts, brief-pdf.ts}
        shares.ts emergency-card.ts note-back.ts alerts.ts metrics.ts export.ts
        data/{medicine-reference.ts, test-aliases.ts, blood-thinning.ts}
  routes/
    +page.svelte                  landing: what CareThread is, sign in
    sign-in/                      phone → OTP
    app/                          family app (requires session + circle membership)
      onboarding/ upload/ documents/[id]/ review/ timeline/ medicines/ labs/
      conditions/ brief/ share/ emergency-card/ circle/ consent/ metrics/ settings/
    s/[token]/                    clinician view: PIN → brief → source pages → note back
    e/[token]/                    emergency card
    api/files/[pageId]/           scoped, short-lived file stream (owner, contributor or valid share session)
scripts/ seed.ts generate-synthetic-records.ts processing-worker.ts
synthetic/                        generated demo PDFs (watermarked)
drizzle/                          migrations
tests/ e2e/
docs/ PLAN.md plan-site.html STATUS.md
```

## 5. Access model

Chain on every server load, action and endpoint: **session → `care_circle_member` for this circle → role → capability**. A URL `circleId` or `documentId` is only a selector; always re-load the row and check that it belongs to the caller's circle. Put this in `care/access.ts` and use it everywhere. Never trust client-sent roles or circle IDs.

Capabilities (`care/capabilities.ts`):

| Capability                                         | owner | contributor          |
| -------------------------------------------------- | ----- | -------------------- |
| `document.upload`                                  | ✔     | ✔                    |
| `record.view`                                      | ✔     | ✔                    |
| `fact.verify` (confirm or correct extracted facts) | ✔     | –                    |
| `medication.edit`                                  | ✔     | –                    |
| `brief.create`                                     | ✔     | ✔                    |
| `share.create`                                     | ✔     | emergency scope only |
| `share.revoke`                                     | ✔     | –                    |
| `note.add`                                         | ✔     | ✔                    |
| `emergency_card.edit`                              | ✔     | –                    |
| `member.manage`                                    | ✔     | –                    |
| `consent.manage`                                   | ✔     | –                    |
| `data.export`, `data.delete`                       | ✔     | –                    |
| `access_log.view`                                  | ✔     | –                    |

Clinician-link and emergency-card access never use this table. They are handled only by `shares.ts` and `emergency-card.ts` with their own token checks (sections 9 and 10).

## 6. Data model (`src/lib/server/db/schema/care.ts`)

Every table has `id uuid pk default random`, `created_at`, `updated_at`. Every table except `care_circle` has `circle_id` (FK, indexed). **Every migration that creates a table must `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` in the same migration, with no permissive policy**: authorisation is enforced in `care/access.ts`, and RLS is defence in depth (same approach as SymphoCare). Add the RLS migration test.

- `care_circle`: name, owner_user_id.
- `care_circle_member`: user_id, role (`owner` | `contributor`), status (`invited` | `active` | `removed`), invited_phone_hash, invited_by. Unique (circle_id, user_id).
- `care_patient` (one per circle in the MVP): display_name, date_of_birth, sex, preferred_language, blood_group (nullable, caregiver-entered), baseline_function_text, devices_text, emergency_contacts jsonb (name, relation, phone; chosen by the owner).
- `care_consent`: subject (`patient_self` | `lawful_guardian`), policy_version, status (`granted` | `withdrawn`), granted_by_user_id, granted_at, withdrawn_at, method (`patient_otp` | `guardian_declaration`), guardian_relation.
- `care_provider`: name, kind (`hospital` | `clinic` | `lab` | `pharmacy` | `other`), nickname, city.
- `care_document`: provider_id (nullable), document_type (`careDocumentType`: `discharge_summary` | `prescription` | `lab_report` | `consultation_note` | `imaging_report` | `bill` | `other`), document_date, title, source (`caregiver_upload` | `camera_scan` | `whatsapp` | `clinician_note_back` | `simulated_abdm`), language, page_count, status (`uploaded` | `processing` | `needs_review` | `ready` | `failed`), uploaded_by.
- `care_document_page`: document_id, page_no, storage_key, mime_type, byte_size, sha256 (duplicate detection), ocr_text (nullable), text_method (`pdf_text` | `ocr`).
- `care_processing_job`: document_id, status (`queued` | `running` | `done` | `failed`), attempts, lease_until, error_code (content-free).
- `care_fact`: document_id, page_no, kind (`condition` | `medication` | `allergy` | `lab_result` | `admission` | `procedure` | `advice` | `follow_up`), value jsonb (per-kind shape, section 7), source_quote (verbatim, at most 200 characters), confidence numeric, verification (`auto` | `verified` | `corrected` | `rejected`), verified_by, verified_at.
- `care_medication`: generic_name, display_name, strength, form, dose, frequency, route, prescriber_provider_id, first_seen_date, last_seen_date, status (`unconfirmed` | `taking` | `stopped`), status_set_by, is_blood_thinning boolean, fact_ids uuid[].
- `care_condition`: text, first_documented_date, last_documented_date, fact_ids uuid[], verification.
- `care_allergy`: substance, reaction, recorded_by (`document` | `caregiver`), fact_ids uuid[], verification. Plus a `care_patient.no_known_allergies_confirmed_at` timestamp (only set by the owner explicitly).
- `care_lab_result`: test_name, normalised_test, value, unit, reference_range_text, flag_as_printed, sample_date, fact_id.
- `care_encounter`: provider_id, kind (`admission` | `visit` | `test`), start_date, end_date, document_ids uuid[], completeness jsonb ({diagnosis, medication, advice, follow_up}: boolean).
- `care_voice_note`: storage_key, language, transcript, last_seen_normal_at (nullable, caregiver-entered), recorded_by.
- `care_brief`: template (`emergency`), snapshot jsonb (frozen), generated_by, generated_at.
- `care_share`: brief_id, token_hash, scope (`brief` | `brief_and_documents`), label (for example "Hospital E ER"), pin_hash, pin_failed_count, locked_until, expires_at, revoked_at, created_by.
- `care_share_access`: share_id, event (`opened` | `pin_failed` | `source_viewed` | `note_added` | `locked`), ip_hash, user_agent_class, at.
- `care_emergency_card`: token_hash, fields jsonb (owner-chosen subset), snapshot jsonb, rotated_at, enabled.
- `care_note_back`: share_id, text (max 1000 characters), document_id (nullable, an uploaded file), author_label (free text, for example "ER doctor").
- `care_alert`: kind, channel (`whatsapp` | `in_app`), sent_at, status. The message contains no health content.
- `care_task_metric`: task (`build_brief` | `find_five_facts`), mode (`paper` | `app`), started_at, ended_at, facts_found, questions_asked, effort_rating (1–5), notes.
- `care_audit_event`: actor_user_id, event_type, resource_type, resource_id, metadata jsonb (sanitised). No PHI.

## 7. Processing and extraction pipeline

1. **Upload or scan** (`/app/upload`):
   - Use `<input type="file" accept="image/*,application/pdf" capture="environment" multiple>`.
   - Client-side canvas step per image: fix EXIF rotation, grayscale and contrast boost, optional crop.
   - Several photos become one document with N pages.
   - Validate with `validateUpload`, store pages privately, compute sha256, and flag duplicates.
2. **Job:** create `care_processing_job`. If `PROCESS_INLINE=true`, run it in the request; otherwise `scripts/processing-worker.ts` picks it up.
3. **Text:** use `document-text-extractor.ts` per page and store `ocr_text` and `text_method`.
4. **Classify:** call `classifyDocument`, then fill `document_type`, `document_date`, provider name and kind. Match or create a `care_provider`, fuzzy-matching on a normalised name.
5. **Extract:** call `extractCareFacts`, validated against a zod schema. Instructions to the model:
   - Extract only what is written. Never infer, never diagnose, never add normal ranges that are not printed.
   - Every item carries `page`, a verbatim `source_quote` and a `confidence` from 0 to 1.
   - Unreadable text is returned as `{ unreadable: true }` with its page, never guessed.

   Shapes per kind:
   - `medication`: name_as_written, strength, form, dose, frequency, duration, route, instructions.
   - `lab_result`: test_as_written, value, unit, reference_range_as_printed, flag_as_printed, sample_date.
   - `condition`: text_as_written.
   - `allergy`: substance_as_written, reaction_as_written.
   - `admission`: admit_date, discharge_date, reason_as_written.
   - `procedure`: text_as_written, date.
   - `advice`: text.
   - `follow_up`: text, date.

6. **Normalise** (`normalise.ts`, deterministic code, no AI):
   - Brand to generic via `medicine-reference.ts`.
   - Test aliases via `test-aliases.ts`.
   - Dates to ISO format.
   - Units kept as printed.
7. **Map** (`extraction-mapper.ts`) facts into `care_medication`, `care_condition`, `care_allergy`, `care_lab_result` and `care_encounter`, merging with existing rows by normalised key and appending `fact_ids`.
8. **Review queue:** facts with confidence below 0.8, any `unreadable` item, and every new medication or allergy go to `/app/review`. The owner confirms, corrects or rejects each one, with the page image shown beside the fact. Contributors can see the queue but not act on it.
9. **Completeness** (`completeness.ts`): per encounter, record whether diagnosis, medication, advice and follow-up are each present. Missing items become **gaps**, for example "Hospital A admission, Mar 2025: no follow-up advice found".
10. **Demo fallback:** when the provider is `unavailable` and `DEMO_MODE=true`, seeded synthetic documents load pre-extracted facts from `scripts/seed-facts.json`. The upload screen labels them "pre-extracted (demo)".

Medication status rules (deterministic):

- New medicines start `unconfirmed`. Only the owner sets `taking` or `stopped`. A "Taking today?" checklist on `/app/medicines` makes this a 30-second task.
- Show "On latest prescription from Neurologist C, 12 Jun 2025" and "Not on the newer prescription from GP Clinic B, 14 Aug 2026" as facts. Never auto-stop a medicine.
- The same generic from two prescribers shows "Listed by 2 providers. Confirm." This is a record note, not advice.
- `is_blood_thinning` is set from a fixed generic list in `blood-thinning.ts`: aspirin, clopidogrel, prasugrel, ticagrelor, warfarin, acenocoumarol, dabigatran, rivaroxaban, apixaban, edoxaban, heparin, enoxaparin. It is used only to list those medicines first by name.

## 8. Emergency Visit Brief (`care/brief/`)

`build-brief.ts` is pure and deterministic: it reads stored rows and returns a typed `EmergencyBrief`. No AI text reaches the brief. Sections, in order:

1. **Header:** name, age from date of birth, sex, preferred language, emergency contacts chosen by the owner, the brief's generated time, and "Prepared by the family from their records. Not a clinical record."
2. **Allergies:**
   - All allergies, each with a verification badge.
   - "No known allergies (confirmed by family on <date>)" only if the owner confirmed it.
   - Otherwise "No allergies recorded".
3. **Blood-thinning medicines:** `is_blood_thinning` and status `taking` or `unconfirmed`, with strength, frequency, prescriber and date.
4. **Conditions:** with first-documented date and provider.
5. **Other current medicines:** `taking` first, then `unconfirmed`, labelled as such.
6. **Recent admissions:** last 24 months.
7. **Latest results:** the latest value per normalised test within 12 months, at most 6. Owner-pinned tests come first. Values and flags are shown exactly as printed.
8. **Baseline function and devices:** caregiver text.
9. **Tonight:** voice-note transcript, and "last seen normal" time if entered.
10. **Gaps:** completeness gaps and unreadable items.

Every line is a `FactLine` showing: the text, a badge (`Family-verified` or `From record, not yet checked`), and a source link to the document and page. The brief fits one phone screen for sections 1–3 without scrolling.

Also provide:

- `brief-pdf.ts`: an A4 one-page PDF with a QR code to the share link, the watermark in demo mode, and the same notice.
- `/app/brief`: preview, record a voice note (Sarvam transcribes it; the owner can edit the transcript), set "last seen normal", pin tests, generate the PDF.

## 9. Sharing with a clinician (`care/shares.ts`, `/app/share`, `/s/[token]`)

**Creating a share:**

- Token: 32 random bytes, base64url, used in `/s/<token>`. Store only its SHA-256 hash.
- PIN: 4 random digits shown to the caregiver once, stored with `scrypt` from `node:crypto`.
- Expiry: default 24 hours; options 4 h, 24 h and 7 days.
- Scope: `brief` or `brief_and_documents`.
- Label: free text.
- The brief snapshot is frozen at creation.
- Show a big QR code (`qrcode`) and a copy-link button.

**Opening a share:**

- Look up the hash. Expired or revoked links return a plain "This link has expired" page (HTTP 410).
- PIN pad: 5 failed attempts lock the share for 15 minutes and alert the owner.
- A correct PIN sets an httpOnly, SameSite=Strict, 30-minute cookie bound to the share ID.

**Clinician view:**

- One screen: the brief, then "Show source" on any line. The source opens a page-image viewer through `/api/files/[pageId]`, which re-checks the share session, scope, and that the page is referenced by the snapshot.
- Buttons: "Mark reviewed" and "Add note back" (text up to 1000 characters and an optional file). The note is stored as a `clinician_note_back` document with status `needs_review`.
- No sign-up, no app, works on any phone.
- English by default with a Tamil toggle for the caregiver-written parts.

**Logging and alerts:**

- Every open, failed PIN, source view and note is written to `care_share_access`.
- On first open and on lock, `alerts.ts` sends WhatsApp if configured, otherwise an in-app alert. Example: "R.'s CareThread brief was opened at 23:42 (Hospital E ER)." Use the initial only, no health content.

**Revoking:** takes effect immediately on the owner's share list. The access log is shown per share.

## 10. Emergency card (`care/emergency-card.ts`, `/app/emergency-card`, `/e/[token]`)

- The owner picks the fields from: name, age, conditions, allergies, blood-thinning medicines, other current medicines, blood group, preferred language, emergency contacts.
- Snapshot it on save.
- `/e/<token>` shows it with **no PIN, by design**. It logs every view and alerts the owner, at most once per 10 minutes per card.
- "Rotate QR" replaces the token. "Disable" turns the card off.
- Outputs:
  - A lock-screen image: render client-side on a canvas (card plus QR) and offer it as a PNG.
  - A printable wallet card PDF from `pdf-lib`.

## 11. Other screens

- `/sign-in`: Phone | Email toggle; phone number or email address, then a 6-digit OTP (email codes via Resend; no passwords). New users go to `/app/onboarding`. A person who uses both gets two separate accounts (no account linking yet).
- `/app/onboarding`, in four steps:
  1. Create the circle.
  2. Fill in the patient profile.
  3. Record consent: the patient confirms with an OTP sent to the patient's own phone, or the owner signs a lawful-guardian declaration with their relation. Store it in `care_consent`.
  4. Optionally invite a contributor.
- `/app` (home): patient card, counts (documents, facts to review, gaps), and big buttons for Scan records, Emergency brief, Share, Emergency card.
- `/app/documents`, `/app/documents/[id]`: filter by provider, type and date; page viewer with extracted facts beside it.
- `/app/timeline`: encounters and documents by date, grouped by provider.
- `/app/medicines`: Taking / Unconfirmed / Stopped tabs, the "Taking today?" checklist, and history per medicine.
- `/app/labs`: table by test, with a sparkline trend for repeated tests and values as printed.
- `/app/conditions`: conditions and allergies, with an "add allergy" form (caregiver-sourced) and "confirm no known allergies".
- `/app/circle`: invite by phone (WhatsApp invite link) or by email (mailto link), list members, remove a contributor.
- `/app/consent`: current consent, history, withdraw. Withdrawing disables all shares and the emergency card.
- `/app/metrics`: two timed tasks (start and stop buttons): `build_brief` and `find_five_facts` (allergies, current medicines, blood-thinning medicine, previous stroke date, last HbA1c), in `paper` or `app` mode. Each run records facts found, questions asked and an effort rating from 1 to 5, and the page shows a comparison table. This is how the demo shows less time, effort and uncertainty.
- `/app/settings`:
  - Language (English or Tamil).
  - Export: a ZIP of all originals plus the brief PDF plus a JSON of facts. Requires re-verifying the OTP.
  - Delete circle: removes all objects and rows, keeps only content-free audit rows, and requires re-verifying the OTP.
- **Simulated ABDM import:** a "Connect ABHA (demo)" button on `/app/upload` that loads `scripts/simulated-abdm-bundle.json` (a synthetic FHIR-like bundle) through a `SimulatedAbdmAdapter`. Documents get `source = simulated_abdm`, and the UI says "Simulated" in plain words.

UI rules:

- Mobile first: 44 px targets, 16 px inputs, bottom tab bar on phones.
- Theme colours from section 3. Coral only for allergies, gaps and expiry.
- Loading and error states on every action.
- Actions disable while pending and show progress text (for example "Reading 5 pages…").
- No fabricated numbers or placeholder health data anywhere outside the seeded synthetic circle.

## 12. Milestones (build in this order; each must pass its acceptance check)

| #   | Milestone                      | Done when                                                                                                                                                                     |
| --- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0  | Scaffold                       | SvelteKit app runs; theme, shell and copied UI components render; env validation; `check`, `lint` and `test:unit` are green                                                   |
| M1  | Copy infrastructure            | Section 3 server modules compile with no SymphoCare leftovers; DB connection; first migration with RLS; RLS test passes                                                       |
| M2  | Auth and circle                | Phone OTP sign-in (`DEMO_MODE` fixed code for seed users); onboarding with consent; `requireCircleAccess` with unit tests for every capability and a cross-circle denial test |
| M3  | Synthetic data                 | `npm run synthetic:generate` writes about 25 watermarked PDFs to `synthetic/` (section 13); `npm run db:seed` creates the demo circle                                         |
| M4  | Upload and pipeline            | Scan and upload, storage, job, text, classify, extract, normalise, map, review queue; demo fallback works without AI keys                                                     |
| M5  | Record views                   | Documents, timeline, medicines with the "Taking today?" checklist, labs with trend, conditions and allergies, gaps                                                            |
| M6  | Brief                          | Emergency brief from fixtures matches a snapshot test; voice note with Sarvam; PDF                                                                                            |
| M7  | Share and clinician view       | Token + PIN + expiry + revoke + lockout + access log + alerts; source viewer; note back; unit tests for token hashing, PIN lockout, expiry and scope                          |
| M8  | Emergency card                 | Card page, rotation, logging, PNG and PDF                                                                                                                                     |
| M9  | Metrics, export, delete, Tamil | Metrics page; export ZIP; delete; Tamil strings for caregiver screens                                                                                                         |
| M10 | End-to-end test and polish     | Playwright covers the demo path (section 14); README with setup, demo accounts, and functional vs simulated; `docs/STATUS.md` final                                           |

If time runs short, cut in this order: Tamil UI → lab sparklines → wallet PDF (keep the lock-screen PNG) → metrics charts (keep the table). Never cut: review queue, source links, PIN, expiry, revoke, access log.

## 13. Synthetic dataset (`scripts/generate-synthetic-records.ts`)

Patient **S. Raman, 64, male, Coimbatore** (synthetic). Caregiver **Priya** (owner), **Karthik** (contributor). Generate with `pdf-lib`, with a "SYNTHETIC – FOR DEMO" watermark on every page:

- **Hospital A:** discharge summary, March 2025. Ischaemic stroke, left-sided weakness; discharge medicines clopidogrel 75 mg OD, atorvastatin 20 mg HS, metformin 500 mg BD, telmisartan 40 mg OD; advice; follow-up with a neurologist in 4 weeks. Also a CT report.
- **GP Clinic B:** six prescriptions, Apr 2025 – Aug 2026, in a handwriting-style font. Embed an OFL font such as Caveat, committed under `scripts/fonts/`. One prescription has a deliberately smudged line, so one medicine is unreadable. One adds glimepiride 1 mg.
- **Neurologist C:** three consultation notes, Jun 2025 – Jun 2026. One note records "allergy: sulfa drugs (rash)". One note has no follow-up line (a completeness gap).
- **Lab D:** five reports, HbA1c on several dates ending 2 Oct 2026 (7.4%), plus lipid profile, creatinine/eGFR and CBC, with printed reference ranges.
- **Pharmacy:** three bills.
- **Physiotherapy:** two notes ("walks with a stick").
- **One Tamil page:** a GP advice note, using an embedded Noto Sans Tamil font.

Also:

- Write `scripts/seed-facts.json` with the expected extraction for each document. It doubles as the demo fallback and as an extraction-accuracy fixture.
- The team will also hand-write and photograph three real paper prescriptions, to show the paper path live.

## 14. Tests

**Unit (Vitest):**

- Capability matrix.
- Cross-circle access denial.
- Share token hash and verify.
- PIN lockout.
- Expiry and revoke.
- Scope enforcement in the file endpoint.
- Medication status rules.
- Blood-thinning flag.
- Completeness gaps.
- `build-brief` snapshot from fixtures.
- `sanitizeAuditMetadata`.
- Normalisation (brand to generic, test aliases).
- RLS migration test.
- Extraction accuracy against `seed-facts.json` when a key is present (skipped otherwise).

**End-to-end (Playwright), one demo path:**

1. Sign in as Priya with the demo OTP.
2. Upload 3 pages.
3. Confirm 2 review items.
4. Tick "Taking today?".
5. Record and type the voice-note transcript.
6. Generate the brief.
7. Create a share.
8. Open `/s/<token>` in a new context.
9. Enter a wrong PIN, then the right PIN.
10. Open the source of the clopidogrel line.
11. Add a note back.
12. Back as Priya, see the access log and alert.
13. Revoke the share; the link returns 410.
14. Open the emergency card.

## 15. Security and privacy checklist (must all hold before demo)

- Every server read and write of circle data goes through `requireCircleAccess`. URL IDs are never authorisation.
- No PHI, phone numbers, OTPs, tokens, PINs, file names, transcripts or extracted text in logs, audit metadata, errors or alert messages.
- Every table enables RLS in its creating migration.
- Private bucket only; signed URLs at most 5 minutes; file endpoint re-checks access.
- Share tokens and PINs are stored only as hashes; PIN attempts limited; links expire and can be revoked; every access logged.
- Security headers in `hooks.server.ts`: CSP, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` on `/s` and `/e`, `noindex` on `/s` and `/e`.
- Rate limits on OTP send and verify, PIN, note back and upload.
- AI providers: send only page text or images needed, with no names in prompts beyond what is on the page; use no-training, zero-retention settings where offered.
- Consent recorded before any upload; withdrawing consent disables sharing.
- Export and delete work.
- The UI never presents extracted data as verified unless a family member verified it.

## 16. Definition of done

- The three-minute demo in `docs/PLAN.md` section 18 runs end to end on a phone and a laptop, with AI keys present and also in demo fallback mode.
- `README.md` covers setup (env, DB, storage), seeding, demo accounts and OTP, the demo script, and a **functional vs simulated** table that matches `docs/PLAN.md` section 13.
- `npm run check`, `npm run lint`, `npm run test:unit` and `npm run test:e2e` pass.
- `docs/STATUS.md` lists what works, what is simulated, known issues and next steps.
