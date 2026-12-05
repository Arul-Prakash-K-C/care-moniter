# Run prompt: phases 2–4

Open Claude Code in `C:\Users\ARUL PRAKASH\Desktop\Projects\SympozenLabs\care-moniter` (auto mode, or with npm, npx and git-status pre-approved) and paste everything below the line.

---

Build the rest of the CareThread MVP with subagents. The foundation (phase 1) is done and green. Your role is the orchestrator: you brief the subagents, check their results yourself, and report to me after every phase. Don't write product code yourself, except small fixes between phases.

**Read first:** `AGENTS.md`, `docs/BUILD_PLAN.md` (the phases, area ownership, contracts and binding foundation outcomes), `docs/STATUS.md` (the contracts that were actually built and how to test), `MASTER_PROMPT.md` (the full spec) and `docs/PLAN.md` (the product). SymphoCare at `C:\Users\ARUL PRAKASH\Desktop\Projects\Intern\SymphoCare` is read-only source code to copy from.

**Ponytail rules.** Put these in every subagent brief, and use the ponytail skill if it is installed:

- Make the smallest complete change.
- Reuse code in this order: this repo, then SymphoCare, then the platform, then installed dependencies. Write new code last.
- Write no abstraction or "for later" code.
- Finish every route, server action, UI state and test the area needs.
- Never cut validation, access checks, security, accessibility, or error handling that prevents data loss.
- Comment a shortcut with a known limit as `// shortcut: <limit>, <when to upgrade>`.
- Every subagent may edit only the files it owns, must not add dependencies, and must not commit.

**Every subagent ends with:** what it built, the commands it ran with their results, what it skipped, and the risks.

## Phase 2: five product areas, in parallel

Launch five subagents in one message, so they run at the same time. Give each one its row from the `docs/BUILD_PLAN.md` section 3 table, the sections of `MASTER_PROMPT.md` named below, and these shared requirements:

- **Phone-first layout** that also works on laptops: 390×844 and 1366×768, 44 px touch targets, loading and error states on every action, and Tamil strings for caregiver-facing text in the area's own `src/lib/i18n/<area>.ts`.
- **Access checks:** every load, action and endpoint calls `requireCircleAccess` with the right capability. The only exceptions are the token routes `/s` and `/e`.
- **Integration tests** in `tests/integration/<area>-*.test.ts` against PGlite, using the helpers in `tests/helpers/`. Each area must test:
  - the happy path;
  - validation failures;
  - owner allowed, contributor allowed or denied as the capability matrix says, a non-member gets 404, and a signed-out user gets 401;
  - one test per piece of non-trivial logic.
- **Done when** `npm run check`, `npm run lint`, `npm run test:unit` and `npm run test:integration` all pass.

The five areas:

1. **circle**: onboarding with consent (patient OTP or guardian declaration), circle members (invite by phone, activate the invite on first sign-in, remove a contributor), consent page (withdrawing it revokes all shares and disables the emergency card), and settings (language; export as a ZIP of originals, brief PDF and facts JSON; delete the circle). Export and delete require `requireRecentVerification`. A minimal store-only ZIP writer with a test is fine; do not add a dependency. Spec: `MASTER_PROMPT.md` sections 5, 6 and 11.
2. **pipeline**: upload and camera scan (client-side canvas: rotation, grayscale, contrast; several photos become one document); documents list and detail with a page viewer; a member-scoped file stream at `/api/files/[pageId]`; the processing service (text, classify, `extractCareFacts` in the Gemini adapter, normalise, map, completeness); the review queue; `GET /api/jobs/process` with Bearer `CRON_SECRET`; demo fallback from `scripts/seed-facts.json` when AI is unavailable; and the simulated ABDM import. Spec: sections 7 and 11.
3. **records**: `/app` home, timeline, medicines with the "Taking today?" checklist and the medication status rules, labs with trends (adapt SymphoCare's comparison trend logic), conditions and allergies (add an allergy, confirm no known allergies), and `/app/metrics` with task timers. Spec: sections 7 (medication rules), 11 and 12.
4. **brief**: implement `buildEmergencyBrief` exactly as section 8 describes (deterministic, with a snapshot test from fixtures); polish `BriefView`; `/app/brief` with the voice note (record, Sarvam transcription, editable transcript), last-seen-normal time, pinned tests and the PDF with QR; and the emergency card (field picker, `/e/[token]` with no PIN, view logging, throttled alert, rotate, disable, lock-screen PNG through a canvas, wallet PDF). Spec: sections 8 and 10.
5. **share**: share creation (32-byte token stored only as a hash, 4-digit PIN stored with scrypt, expiry, scope, label, QR, frozen snapshot); the share list with revoke and access log; `/s/[token]` (410 when expired or revoked, a PIN pad with a lockout after 5 failures, a 30-minute share cookie, `BriefView`, a share-scoped file stream at `/s/[token]/file/[pageId]` that only serves pages in the snapshot when the scope allows, "Mark reviewed", and note back); and alerts. Contributors may only create `brief`-scope shares. Spec: section 9.

**After phase 2:**

- Run all four checks yourself.
- Merge any shared-file changes that agents reported they needed, then re-run the checks.
- Report to me in a short table: area, built, tests added, skipped, risks.

## Phase 3: integration (one subagent, after phase 2)

The integration agent must:

- **Synthetic data:** implement `scripts/generate-synthetic-records.ts` (about 25 watermarked PDFs per `MASTER_PROMPT.md` section 13; download the OFL fonts Caveat and Noto Sans Tamil into `scripts/fonts/`), write `scripts/seed-facts.json` to match, and write `scripts/seed.ts`. The seed creates Priya (`+919000000001`, owner) and Karthik (`+919000000002`, contributor), the circle, the patient, consent, and the documents ingested through the pipeline in demo fallback mode.
- **Access matrix test:** add `tests/integration/rbac-matrix.test.ts`. It enumerates every route's load and action and every endpoint under `/app`, `/api`, `/s` and `/e`, and asserts the result for owner, contributor, removed member, another circle's owner, signed-out user, a valid share session, and an expired or revoked share. It fails if a new route is added without a matrix entry.
- **End-to-end tests:** run `npx playwright install chromium`, then make `tests/e2e/demo-path.spec.ts` cover the full demo path from `MASTER_PROMPT.md` section 14 on both the `phone` and `laptop` projects, plus the existing smoke test.
- Fix any integration breaks across areas.
- **Docs:** update `README.md` (setup, env, demo accounts, demo script, and a functional vs simulated table) and `docs/STATUS.md`.
- **Done when** `npm run check`, `npm run lint`, `npm run test:unit`, `npm run test:integration`, `npm run build` and `npm run test:e2e` all pass.

**After phase 3:** report the test counts and anything still failing.

## Phase 4: review and fix

1. Launch one **read-only** reviewer subagent with no edit tools. Give it the code, not your conclusions. It checks against `MASTER_PROMPT.md` section 15:
   - access control on every route;
   - token, PIN and cookie handling;
   - no PHI, phone numbers, OTPs, tokens or file names in logs, audit, errors or alert text;
   - RLS in migrations;
   - the file endpoints' scope checks;
   - rate limits;
   - security headers;
   - that the brief never shows unverified data as verified;
   - that nothing in the UI reads as clinical advice.

   It returns findings ranked by severity, each with a file, line and failure scenario.

2. Launch one subagent to fix the confirmed findings. It adds a test for each fix and re-runs all six checks.
3. Report to me: the findings, what was fixed, what is left open, and the final check results.

**Do not commit or push.** At the end, ask me whether to commit, and propose a commit message.
