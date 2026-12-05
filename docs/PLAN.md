# CareThread: AITHON '26 healthcare plan

Status: plan, no code written · Created 2026-12-05 (event day) · Problem statement: "Personal Medical History Access Across Providers", AITHON '26, Coimbatore.
Visual version of this plan: `docs/plan-site.html` (also published as a private artifact: https://claude.ai/artifact/7Kg4FwX8bVonYwHxfcNUxN). SymphoCare file paths below are relative to the SymphoCare repository at `C:\Users\ARUL PRAKASH\Desktop\Projects\Intern\SymphoCare`. The build prompt is `MASTER_PROMPT.md` at the repository root. The 2026-12-05 version was planned on the assumption of a roughly 24-hour event.

## 1. The answer in one paragraph

Build **CareThread**: a phone-first app where a family caregiver turns a bag of paper and digital records from several providers into a checked, source-linked health history, and hands a clinician a **one-screen Visit Brief** in under a minute through a QR code or link with a PIN. The MVP covers **one caregiver (a daughter), one patient (her father, a stroke survivor with diabetes and hypertension), four providers, and one care moment: an emergency visit to a hospital that has never seen him.** It is a separate app with its own database and logins. It copies proven SymphoCare modules (OCR and extraction, storage, Sarvam, WhatsApp, audit and consent patterns, PDF) and adds what SymphoCare lacks: a caregiver (proxy) model, a provider-independent record vault, fact extraction with citations, the brief, and time-limited sharing.

## 2. Real pain points

Evidence numbers are from the problem statement's sources [1]–[4].

| #   | Pain point                                                    | Evidence or reasoning                                                        | What the product must do                                                                    |
| --- | ------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1   | Records are not with the family at the moment of need         | 39.2% left some or all documents at home [1]                                 | Records live on the phone, plus an offline copy and a printed card                          |
| 2   | Handwritten notes cannot be read                              | 19.9% of brought documents illegible [1]                                     | OCR plus a caregiver check, original image one tap away                                     |
| 3   | Records are incomplete                                        | Only 32.8% had diagnosis, medication, care advice and follow-up together [1] | Per-visit completeness check on those four categories; show gaps, never fill them           |
| 4   | Too much paper, the relevant page cannot be found             | Carrying multiple records, hard to find information [2]                      | Classify, date and index every page; search; show only what the moment needs                |
| 5   | History is split across providers and formats                 | Siloed apps, fragmented history [4]; paper + digital [problem]               | One vault across all providers, any format, (SymphoCare clinic feed in P2)                  |
| 6   | The caregiver explains from memory under stress               | Next clinician relies on what the family recalls [problem]                   | A prepared brief; a voice note for "what happened tonight"                                  |
| 7   | The current medicine list drifts                              | Medicines changed by different doctors over time                             | Medicine timeline with prescriber and date; caregiver confirms "taking today"               |
| 8   | The clinician has minutes and no trust in a family summary    | Repeated work and uncertainty [problem]                                      | Five key facts on one screen, each linked to its source page, verified vs unverified marked |
| 9   | The person at the hospital may not be the main caregiver      | Families share care                                                          | Care circle with roles; the emergency card works for anyone                                 |
| 10  | The patient may not be able to consent (aphasia after stroke) | Stroke example [problem]                                                     | Consent from patient or lawful guardian, recorded and revocable                             |
| 11  | Tamil documents and Tamil-speaking families                   | Coimbatore context                                                           | Tamil and English UI; Tamil voice notes                                                     |
| 12  | Digital systems exist but completeness is unknown             | 97.61 crore ABHA IDs, completeness not measured [3][4]                       | Do not depend on ABDM; treat it as one future source                                        |

## 3. What the judges expect

From "Scope for builders":

- One caregiver, one patient, more than one provider, one care moment, and why that moment matters.
- An end-to-end task on synthetic records: prepare and hand over history.
- Both sides shown: the caregiver and the clinician using the result. An upload screen alone does not count.
- A clear paper-to-digital path.
- An honest list of what works and what is simulated, with no assumed hospital access.
- Synthetic data, with privacy, consent and trust designed in.
- No diagnosis or treatment advice.
- Proof of less time, effort or uncertainty: task completion, time to find key records, missing information, caregiver effort.

## 4. Chosen user and care moment

- **Caregiver:** Priya, 34, lives with her father in Coimbatore and coordinates his care. Her brother Karthik in Chennai helps remotely. (Synthetic.)
- **Patient:** S. Raman, 64 (synthetic). Ischaemic stroke in March 2025, type 2 diabetes, hypertension, on an antiplatelet medicine, a recorded sulfa allergy, walks with a stick.
- **Providers (synthetic):** Hospital A (stroke admission, discharge summary), GP Clinic B (handwritten prescriptions every 1–2 months), Neurologist C (follow-up notes), Lab D (HbA1c, lipid, kidney function), plus pharmacy bills and physiotherapy notes. About 25 documents, some handwritten, one in Tamil.
- **Care moment:** at night Raman falls and is taken to **Hospital E**, which has no records. The ER team needs his conditions, allergies, current medicines (especially blood-thinning ones), his previous stroke and baseline function, recent results, and when he was last seen normal, in the first minutes.
- **Why this moment:** it is the least prepared and most time-critical of the three moments, records are most likely to be at home, and the person present may be stressed or not the main caregiver. A brief that works here also works for a new specialist (phase 2 template) and a review visit.

## 5. Product: CareThread

### End-to-end task

1. **Capture:** Priya scans paper with her phone camera, uploads PDFs or forwards WhatsApp photos.
2. **Understand:** each page is classified (discharge summary, prescription, lab report, consultation note, bill), dated, attached to a provider, and its facts extracted with a link back to the page.
3. **Check:** Priya confirms low-confidence facts in a short review queue and ticks "taking today" on the medicine list.
4. **Prepare:** the Emergency Visit Brief builds itself; gaps are listed ("No discharge summary for the 2025 admission").
5. **Hand over:** at Hospital E she shows a QR code or sends a link; the doctor opens it without an app, enters a PIN she tells them, and reads one screen. Any fact opens its source page.
6. **Close the loop:** the doctor or Priya adds the ER summary back; it joins the timeline as provider-sourced.

### Features

MVP = built in the hackathon. P2 = after the event. Later = needs partners or certification.

**Capture (paper to digital)**

- MVP: multi-page camera scan with crop and enhance; PDF/image upload; manual entry for facts with no document.
- MVP: Tamil or English voice note for "what happened tonight" and "last seen normal" (Sarvam STT), stored as caregiver-sourced.
- P2: SymphoCare clinic feed, an integration that pushes the visit summary SymphoCare already produces when a consultation completes.
- P2: WhatsApp forwarding to a CareThread number (Meta WhatsApp integration exists).
- Later: ABDM PHR pull of linked records with consent (simulated in demo with a synthetic FHIR bundle).

**Understand**

- MVP: page classification by document type; provider and date detection from letterhead.
- MVP: text-first extraction (PDF text layer), OCR fallback, structured fields per type with page citation and confidence.
- MVP: normalisation of medicine names (generic) and test names (aliases); duplicate page detection.
- MVP: per-visit completeness on the four categories (diagnosis, medication, care advice, follow-up).
- P2: bounding-box highlights on the source image; handwriting confidence heatmap.

**Health record views**

- MVP: timeline by provider and date; conditions; allergies; medicine list (current, stopped, unconfirmed) with prescriber and date; lab results table with trend for repeated tests; documents library with filters.
- MVP: search records ("last MRI") that returns documents and pages, not answers.
- P2: medicine changes view ("started by Neurologist C on 12 Jun 2025").

**Visit Brief**

- MVP: Emergency template: identity, emergency contacts, conditions, allergies, current medicines (blood-thinning ones listed first, by name only), previous stroke date and side, baseline function as recorded by caregiver, last results, recent admissions, caregiver's voice note transcript, gaps.
- MVP: every line marked caregiver-verified or auto-extracted, with a source link; a fixed notice: "Prepared by the family from their records. Not a clinical record."
- MVP: printable one-page PDF with a QR to the originals (paper fallback).
- P2: New Specialist and Review templates; specialty variants (neurology, cardiology, diabetes).

**Share and hand over**

- MVP: share link and QR, scoped to brief only or brief + documents; expiry (default 24 h for emergency); 4–6 digit PIN with attempt limit; revoke; access log; WhatsApp alert to the caregiver on each opening.
- MVP: emergency card: minimal data, shown on lock-screen wallpaper image and printable wallet card, opens without PIN by design, each scan logged and alerted, QR rotatable.
- MVP: clinician view: one screen, mobile and desktop, tap to source, "mark reviewed", "add note back".
- P2: SymphoCare doctors can import a brief into a consultation as a Smart File.

**Care circle**

- MVP: invite family by phone; roles Owner and Contributor (co-owner in P2); patient profile with consent record.
- P2: multiple patients per circle (both parents); task reminders for follow-ups listed in records.

**Measure**

- MVP: built-in task timer (time to produce the brief; time for a clinician to find five key facts), missing-information count, short effort rating after each task.

**Governance**

- MVP: consent records, audit trail, export everything as ZIP + PDF, delete account and data.
- P2: offline PWA with the last brief cached; passkey sign-in.

### Out of scope (by design)

Diagnosis, treatment advice, drug interaction checks, triage scoring, insurance claims, acting as the legal medical record. SymphoCare's allergy matching is not reused for advice in CareThread; allergies are shown as recorded.

## 6. End users

| User                                              | Uses CareThread to                            | Needs a login   |
| ------------------------------------------------- | --------------------------------------------- | --------------- |
| Primary caregiver, or the patient if able (Owner) | Build, check, share the history               | Yes             |
| Other family caregivers (Contributor)             | Add records, view, share in an emergency      | Yes             |
| ER doctor / nurse at a new hospital               | Read the brief, open sources, add a note back | No (link + PIN) |
| New specialist / existing doctor, any clinic      | Same, before or during a visit                | No (link + PIN) |
| Paramedic or bystander                            | Read the emergency card                       | No              |

The team runs the service through the hosting, database and log dashboards; there is no admin console in the MVP.

## 7. Roles and access

Four roles for the MVP; two of them need a login. Decisions of 2026-12-05:

- Manager and Viewer dropped: the brief scopes the MVP to one caregiver, and Contributors can create an emergency share.
- Patient merged into Owner: the Owner is whoever controls the record, the patient if able or the caregiver acting for them. The patient is a profile with a recorded consent (the patient's own OTP on the caregiver's phone, or a lawful-guardian declaration), not a separate login. A co-owner option in P2 lets a patient take control later.
- SymphoCare doctor dropped: CareThread is a separate build, so doctors at any clinic use the clinician link. The SymphoCare clinic feed is a P2 integration.
- Platform admin dropped: no admin console in the MVP; the team uses hosting, database and log dashboards, which never show health content.

| Capability                       | Owner | Contributor    | Clinician link | Emergency card |
| -------------------------------- | ----- | -------------- | -------------- | -------------- |
| Upload documents                 | ✔     | ✔              | –              | –              |
| Confirm / correct facts          | ✔     | –              | –              | –              |
| Edit medicine list               | ✔     | –              | –              | –              |
| View full record                 | ✔     | ✔              | scoped         | –              |
| Create brief                     | ✔     | ✔              | –              | –              |
| Create share link / QR           | ✔     | emergency only | –              | –              |
| Revoke links                     | ✔     | –              | –              | –              |
| View brief                       | ✔     | ✔              | ✔              | minimal        |
| Open source pages                | ✔     | ✔              | if scoped      | –              |
| Add note back                    | ✔     | ✔              | ✔              | –              |
| Edit emergency card              | ✔     | –              | –              | –              |
| Invite / remove members          | ✔     | –              | –              | –              |
| Record or update patient consent | ✔     | –              | –              | –              |
| Export / delete all              | ✔     | –              | –              | –              |
| View access log                  | ✔     | –              | –              | –              |

Examples: Owner = Priya, the daughter who manages her father's care (or Mr. Raman himself, if he managed his own). Contributor = Karthik, the son in Chennai, or a home nurse who uploads notes. Clinician link = the ER doctor at Hospital E. Emergency card = a 108 paramedic.

### Logins

- Owner and Contributor: phone number + OTP (WhatsApp or SMS), optional passkey, app lock with device biometrics.
- Clinician: no account. Link or QR + PIN told by the caregiver. Link expires; PIN attempts are limited.
- Emergency card: no login, minimal data only.

### Demo accounts (synthetic)

Priya (Owner) and Karthik (Contributor), plus an ER link + PIN for Hospital E and Mr. Raman's emergency card. Judges walk through on Priya's account.

## 8. Architecture

```
Capture            Processing pipeline                 Care record              Brief & share             Clinician side
-------            -------------------                 -----------              -------------             --------------
Camera scan  ─┐    queue job → classify page →         patient, providers,      template engine →         link / QR + PIN →
PDF upload   ─┼──▶ text layer or OCR → extract   ──▶   encounters, conditions,  frozen brief snapshot ──▶  one-screen view,
WhatsApp     ─┤    fields with page citation →         medicines, allergies,    → PDF                      tap to source,
Voice note   ─┤    normalise → dedupe →                labs, documents, gaps    share token (hashed)       note back
SymphoCare P2─┤    caregiver review queue                                       emergency card
ABDM (sim.)  ─┘
                         Consent · Audit · Encryption · RLS by care circle · Access alerts
```

- **Tenancy:** a `care_circle` is the boundary. Every read and write goes session → circle membership → role → permission, mirroring SymphoCare's chain. URL IDs are selectors only.
- **AI rules:** extraction only, never inference. Output is strict JSON against a schema with page references and confidence. The brief is assembled by deterministic templates from stored facts; no free-text generation reaches the clinician. Clinical questions are refused.
- **Share tokens:** 256-bit random, stored as SHA-256 hash; scope and a frozen brief snapshot per share; expiry; PIN hash with rate limit; revocation; access log with hashed IP.
- **Storage:** private bucket in an Indian region, server-side encryption, 5-minute signed URLs, never public.

### New tables (all with RLS)

`care_circle`, `care_circle_member`, `care_patient`, `care_consent`, `care_provider`, `care_document`, `care_document_page`, `care_processing_job`, `care_fact` (type, value JSON, source page, confidence, verification status, verified by), `care_encounter`, `care_medication`, `care_condition`, `care_allergy`, `care_lab_result`, `care_brief`, `care_share`, `care_share_access`, `care_emergency_card`, `care_note_back`, `care_task_metric`.

## 9. Preferred stack

CareThread is a **separate build**: its own repository, database, auth instance and deployment. It uses the same stack as SymphoCare and copies a few SymphoCare modules in (section 10). It shares no data or logins with SymphoCare.

| Layer            | Choice                                                                                                                                                             | Why                                                 |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| App              | New SvelteKit 2 + Svelte 5 + TypeScript app; routes `/app` (family), `/s/[token]` (clinician), `/e/[token]` (emergency card)                                       | Same stack the team already knows                   |
| UI               | Tailwind 4 + DaisyUI, SymphoCare colour theme, Lucide icons; installable PWA                                                                                       | Familiar components; offline brief                  |
| Database         | Its own Neon Postgres project + Drizzle, RLS on every table; Postgres full-text search                                                                             | No vector DB needed for MVP                         |
| Auth             | Its own Better Auth instance + phone OTP; passkeys later                                                                                                           | Session rules copied from SymphoCare                |
| Files            | S3-compatible bucket, India region, SSE, signed URLs                                                                                                               | Storage module copied from SymphoCare               |
| Jobs             | Background worker for OCR, same pattern as SymphoCare's document-processing job                                                                                    | OCR off the request path                            |
| OCR + extraction | Provider-neutral document-intelligence module copied from SymphoCare (Gemini adapter); a Claude adapter (claude-sonnet-5-5) is an option for structured extraction | Swap per accuracy and cost; zero-retention settings |
| Voice            | Sarvam AI (STT, Tamil), adapter copied from SymphoCare                                                                                                             | Already proven                                      |
| Messaging        | Meta WhatsApp Cloud API, adapter copied from SymphoCare                                                                                                            | OTP, alerts, forwarding                             |
| PDF / QR         | `pdf-lib` + one small QR library                                                                                                                                   | Printable brief and cards                           |
| Hosting          | Vercel + worker host; Indian region for data                                                                                                                       | Same deploy pattern                                 |

## 10. SymphoCare: what we copy in, what is missing

Modules are copied into the new app (or later moved into a shared package). CareThread never reads SymphoCare's database.

### Reuse

- Auth, sessions, audit (`recordAuditEvent`), logging rules, permission chain pattern, RLS test (`tests/security-rls-migrations.test.ts`).
- Smart Files pipeline: `smartFileDocument`, `smartFileProcessingJob`, `smartFileExtraction`, `smartFileExtractedField`; `document-intelligence/document-text-extractor.ts` (PDF text first, OCR fallback); `document-comparison-trends.ts` for lab trends.
- `integrations/visiting-card-ocr.ts` ideas for letterhead and provider detection.
- Medicine master (generic names) and investigation catalogue aliases for normalisation.
- Patient portal consent (`patientPortalConsent`), release (`patientPortalRelease`), file share semantics (`patientPortalFileShare`).
- `patient-portal/visit-summary.ts`: already releases a patient-facing visit summary when a consultation completes; the P2 SymphoCare clinic feed would send this to CareThread through an API, with the patient's consent.
- `integrations/sarvam.ts`, `integrations/meta-whatsapp.ts`, `integrations/storage.ts`, `pdf-lib`.
- Theme, layout shell, tables, pagination, form patterns.

### Missing (to build)

- Caregiver / proxy model: a portal account today links to one patient record per clinic and is the patient; no family, dependent or delegate.
- Patient-held, provider-independent vault: Smart Files are clinic-owned; patient uploads are limited (PDF/JPEG/PNG/WebP, 10 MB) and not a cross-provider history.
- Providers outside SymphoCare as first-class records.
- Extraction of discharge summaries and prescriptions into a medicine timeline with citations (today's comparison flow targets lab reports).
- Medicine list reconciliation across providers.
- Visit Brief, completeness check, gaps.
- Time-limited share links, PIN, QR, clinician view without login, emergency card, access alerts.
- Phone OTP sign-in.
- Offline PWA, Tamil UI.
- Live ABDM / ABHA: only a readiness boundary exists (`abdm/readiness.ts`, NO-GO); no ABHA create, verify or link.

## 11. Customisation

- Brief templates by care moment (emergency, new specialist, review) and specialty.
- Section visibility per share (for example hide mental health or sexual health records).
- Emergency card fields, chosen by the caregiver.
- Share defaults: expiry, PIN on or off, brief-only or with documents.
- Language: Tamil, English (Hindi later); large-text and high-contrast modes.
- Print layout: A4 one page or wallet card.
- Provider nicknames ("Dr. Kumar, GP").
- Alert channel: WhatsApp, SMS, none.
- P2, for SymphoCare clinics: clinic branding on pushed summaries, opt-in auto-push.

## 12. Privacy, consent and trust

- Consent from the patient, or from a lawful guardian where the patient cannot consent (DPDP Act 2023, s.9), recorded with version and time; revocable.
- Data minimisation: each share carries only its scope; the emergency card carries the minimum.
- Every access is logged and the caregiver is alerted; links expire and can be revoked.
- Trust: every fact shows its source page and whether a family member verified it.
- No health content, phone numbers, ABHA IDs, tokens or file names in logs or audit metadata (existing SymphoCare rule).
- Encryption at rest and in transit; Indian data residency; AI providers on no-training, zero-retention terms.
- Export and delete on request. Demo uses only synthetic records.

## 13. Functional vs simulated (demo)

| Functional                                           | Simulated                                                                |
| ---------------------------------------------------- | ------------------------------------------------------------------------ |
| Scan / upload, OCR, extraction with citations        | ABDM / ABHA record pull (synthetic FHIR bundle through a mock adapter)   |
| Review queue, timeline, medicines, labs, gaps        | Hospital EMR import (none assumed)                                       |
| Emergency brief, PDF, emergency card                 | SMS OTP (dev OTP code) unless a provider is configured                   |
| Share link + QR + PIN + expiry + revoke + access log | WhatsApp forwarding (functional only if Meta credentials are configured) |
| Clinician view with tap-to-source and note back      | Hospital E itself (role-played)                                          |
| Tamil voice note transcription (Sarvam)              |                                                                          |
| Task timer and metrics                               |                                                                          |

## 14. Feasibility

| Part                                 | Feasibility      | Main risk                               | Mitigation                                                |
| ------------------------------------ | ---------------- | --------------------------------------- | --------------------------------------------------------- |
| Capture and storage                  | High             | –                                       | Storage module copied from SymphoCare                     |
| OCR of printed records               | High             | –                                       | Text layer first                                          |
| OCR of handwritten prescriptions     | Medium–low       | Misread medicine names                  | Caregiver confirms; image always shown; marked unverified |
| Tamil documents                      | Medium           | OCR quality                             | Keep original visible; voice note as alternative          |
| Structured extraction with citations | Medium–high      | Wrong field mapping                     | Strict schema, confidence, review queue                   |
| Brief and PDF                        | High             | –                                       | Deterministic templates                                   |
| Share, PIN, QR, emergency card       | High             | Link leakage                            | Expiry, PIN, scope, alerts, revoke                        |
| Clinician adoption                   | Medium           | Distrust, no time                       | No app, one screen, sources visible                       |
| ABDM integration                     | Low during event | Requires registration and certification | Simulated; phase 3                                        |
| Regulatory                           | Medium           | Being treated as clinical software      | No diagnosis or advice; DPDP compliance                   |

Overall: the MVP is feasible in about 24 hours because the auth setup, storage, OCR jobs, consent and audit patterns, WhatsApp, Sarvam and PDF code already exist in SymphoCare and can be copied in. The hard part is extraction quality on handwriting, which the review queue and visible sources handle.

## 15. Measuring the result (targets to measure, not claims)

- Time for the caregiver to produce the brief from a pile of 25 synthetic documents: paper vs CareThread.
- Time for a clinician (or a stand-in) to find five key facts: allergies, current medicines, blood-thinning medicine, previous stroke date, last HbA1c.
- Missing information: count of the four categories absent per visit, before and after review.
- Caregiver effort: a 1–5 rating after each task; number of questions the clinician had to ask.

## 16. Team roles

Hackathon (4–5 people):

- Product and pitch lead (also UX): scope, persona, demo script, metrics session.
- Full-stack A: caregiver app, auth, care circle, records views.
- Full-stack B: brief, PDF, share links, clinician view, emergency card.
- AI engineer: synthetic dataset, OCR and extraction pipeline, normalisation.
- Clinical advisor (mentor or doctor friend): checks brief fields and wording; confirms nothing reads as advice.

After the event: security and compliance owner, QA, ABDM integration engineer, caregiver research lead.

## 17. Build plan

**How it is built (decided 2026-12-05):** AI agents working in phases, in ponytail style (smallest complete change):

1. One foundation agent builds the scaffold, schema, auth, access control and test harness.
2. Five agents build product areas in parallel on separate files: circle and consent, documents and pipeline, record views, brief and emergency card, sharing.
3. One integration agent adds the seed data and end-to-end tests, and fixes what breaks.
4. A read-only reviewer checks security and access.

Local development and every test run without cloud accounts (PGlite, local storage, demo sign-in codes). Production needs the items in `docs/PREREQUISITES.md`. Details: `docs/BUILD_PLAN.md`.

### 24-hour event plan (adjust to the event clock)

| Hours | Work                                                                                                                   |
| ----- | ---------------------------------------------------------------------------------------------------------------------- |
| 0–2   | Lock scope; write and print the synthetic set (typed + handwritten + one Tamil page); schema and migrations            |
| 2–8   | Upload and scan; processing job; classification and extraction to JSON; review queue                                   |
| 8–14  | Timeline, medicines, labs, documents; completeness and gaps; brief template                                            |
| 14–18 | Share link, PIN, QR, expiry, revoke, access log; clinician view with tap to source; emergency card                     |
| 18–21 | PDF; Tamil voice note; note back; task timer                                                                           |
| 21–24 | Test with 3 people (paper vs app timing); fix; pitch deck with functional vs simulated slide; record backup demo video |

### After the event

- Weeks 1–4: offline PWA, Tamil UI, security checklist, RLS and token tests, accessibility.
- Months 2–3: SymphoCare clinic feed for every pilot clinic, WhatsApp forwarding, new-specialist and review templates, multi-patient circles.
- Months 4–6: ABDM sandbox (PHR linking with consent), FHIR export, pilots with a Coimbatore hospital ER and a stroke support group.

## 18. Three-minute demo script

1. The bag: 25 paper records on the table; ask the room to find his allergy and current medicines (timer).
2. Priya scans five pages and adds a PDF from the lab.
3. Extraction runs; she confirms two unclear medicines from a handwritten prescription.
4. Night: "Appa fell." She records a Tamil voice note; the Emergency Brief is ready.
5. At Hospital E: the doctor scans the QR, enters the PIN, reads one screen, taps the antiplatelet medicine and sees the original prescription.
6. Priya's phone: "Hospital E opened the brief at 23:42." She revokes the link after discharge; the ER summary is added back.
7. Close with the measured times, the functional vs simulated slide, and the privacy design.

## 19. Business model (short)

Free for families. SymphoCare clinics get the connected-provider feed and brief import as part of their plan; hospitals and stroke programmes can pilot an ER intake view. No sale of data, no ads.
