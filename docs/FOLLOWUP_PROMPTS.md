# Follow-up prompts (run after phases 2–4 finish)

Run these in Claude Code from this folder, one at a time, after `docs/RUN_PROMPT.md` has completed and its final checks are green. Each one must keep `npm run check`, `lint`, `test:unit`, `test:integration`, `build` and `test:e2e` green and update `docs/STATUS.md`.

## 1. Email sign-in (decided 2026-12-05)

```
Add email sign-in alongside phone, ponytail style (smallest complete change):
- Better Auth `emailOTP` plugin (better-auth/plugins): 6-digit code, same expiry and attempt limits as phone, sign-up on first verification. No passwords.
- Send codes through Resend's REST API (`POST https://api.resend.com/emails`, Bearer RESEND_API_KEY) with the built-in fetch in a small `integrations/resend.ts`. No new dependency. Return an IntegrationResult like the other integrations and send a plain, short email with the code and no health content. Env: RESEND_API_KEY, EMAIL_FROM (for example `CareThread <login@yourdomain>`); validate both in config/env.ts. A production deployment needs either Resend or WhatsApp configured. In DEMO_MODE, the synthetic addresses priya@example.com and karthik@example.com accept the fixed demo code (246810) and send nothing. Never log codes or email addresses.
- /sign-in: a Phone | Email toggle with the same two-step flow, loading and error states, phone and laptop layouts, and English and Tamil strings.
- Invites: the owner can invite by phone or email. Store a hash of the invited email next to the phone hash (new migration, RLS unchanged), and activate the invite on that person's first sign-in by either channel.
- Alerts: send to the owner's email when WhatsApp is not configured but Resend is, otherwise in-app. No health content.
- Known limit: one person using both phone and email gets two accounts; add the comment `// shortcut: no account linking between phone and email, add Better Auth account linking when users ask`.
- Tests: email OTP sign-up and sign-in (integration, against PGlite, with the Resend call stubbed), the Resend adapter (request shape, error mapping, no key → not configured), email invite activation, the env rule, and an e2e sign-in by email on the phone and laptop projects.
- Update README, docs/PREREQUISITES.md (Resend as a sign-in channel; sending to anyone needs a domain verified in Resend, while the test sender onboarding@resend.dev only delivers to the Resend account owner's address) and MASTER_PROMPT.md section 1 (sign-in by phone or email).
```

## 2. Guarded demo deployment (for the hackathon live site)

```
Add a guarded demo deployment: allow DEMO_MODE in production only when ALLOW_DEMO_DEPLOYMENT=true, keep it limited to the synthetic demo phones and emails, show a "Demo deployment — synthetic data" banner on every page when it is on, bundle scripts/seed-facts.json so the demo fallback works on Vercel, add tests for the env rule, and document in docs/PREREQUISITES.md that both variables must be removed before real users.
```

## 3. Re-run the production migration

After any prompt that adds a migration, ask Claude to migrate Neon again using the connection string in `.env.neon` (git-ignored). It applies only the new migrations.
