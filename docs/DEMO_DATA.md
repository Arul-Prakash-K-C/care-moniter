# Demo data: the two-patient family

Everything here is synthetic. Every page of every record is watermarked "SYNTHETIC — NOT A REAL RECORD". Do not upload real records to a demo deployment.

## Load it

```
npm run db:seed                  # leaves an existing demo family alone
npm run db:seed -- --reset-demo  # deletes the demo family (and its stored files) and seeds it again
```

- The seed runs the real upload, processing, review, share and card services. Documents are read through the demo fallback (`scripts/seed-facts.json`), so no AI calls are made.
- It refuses `NODE_ENV=production`. To seed a deployed demo, run it from a trusted laptop with `DATABASE_URL` (Neon) and `STORAGE_*` (the bucket) set for that deployment, and `PUBLIC_APP_URL` set to the site's URL so the printed links are correct.
- `--reset-demo` deletes only circles owned by the demo phones (+919000000001 to +919000000005). Other users and their circles are never touched.
- At the end it prints the logins, both share links with their PINs, and both emergency-card links.
- **Share links expire after 7 days at most.** Run `--reset-demo` shortly before each demo.

## The family

| Patient        | Age, sex   | What the records show                                                                                      | Documents |
| -------------- | ---------- | ---------------------------------------------------------------------------------------------------------- | --------- |
| **S. Raman**   | 64, male   | Stroke (hospital discharge), type 2 diabetes, hypertension, neurology and GP follow-ups, labs              | 22        |
| **R. Lakshmi** | 58, female | Type 2 diabetes, hypothyroidism, knee osteoarthritis, penicillin allergy, a 2025 day-care knee arthroscopy | 12        |

## Logins

Sign in at `/sign-in` with the phone number and code **246810**. Both `9000000001` and `+919000000001` work.

| Person  | Who                       | Phone        | S. Raman    | R. Lakshmi                      |
| ------- | ------------------------- | ------------ | ----------- | ------------------------------- |
| Priya   | daughter, lawful guardian | `9000000001` | owner       | owner                           |
| Karthik | son                       | `9000000002` | contributor | contributor                     |
| Lakshmi | wife (the second patient) | `9000000003` | contributor | –                               |
| Anitha  | home nurse                | `9000000004` | contributor | –                               |
| Meena   | Lakshmi's sister          | `9000000005` | –           | invited; joins on first sign-in |

- **Owner** (Priya): everything, including sharing with any scope, revoking links, the emergency card, members, export and delete. Priya belongs to two circles, so she gets the **patient switcher**.
- **Contributor**: upload, view, review, brief and notes. A contributor may create only brief-only share links.
- Lakshmi's consent for her own circle was confirmed by code to her phone during seeding; Priya runs that circle as owner.
- `priya@example.com` and `karthik@example.com` accept 246810 on the Email tab. They are separate accounts with no circle.

## Per patient

Each circle has:

- Confirmed facts plus some left in the review queue (one handwritten line is flagged as unreadable, never guessed).
- Medicines with today's "taking" answers and one stopped.
- Pinned lab trends.
- One active share link with a fixed PIN, and one revoked link.
- An access log (opened, wrong PIN, source viewed), a clinician's note back, alerts, an emergency card, and paper-versus-app metrics.

| Patient    | Share link PIN | Share scope               |
| ---------- | -------------- | ------------------------- |
| S. Raman   | **2468**       | brief and the cited pages |
| R. Lakshmi | **1357**       | brief and the cited pages |

The link tokens are random on each seed; copy them from the seed output. Clinicians and the emergency card need no account. The card has no PIN, by design; every view is logged.

## Demo mode warning

With `DEMO_MODE=true`, **any valid mobile number** signs in with 246810. That includes the demo phones, so anyone who knows them can open the demo family. A production build runs with `DEMO_MODE` only when `ALLOW_DEMO_DEPLOYMENT=true` is also set, and then every page shows a "Demo deployment — synthetic data" banner.

**Remove both variables before any real user signs up**, and set up a real sign-in channel (Resend or WhatsApp).
