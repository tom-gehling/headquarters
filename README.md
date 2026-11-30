# HQ: tomgehling.com

Tom's private dashboard: every project's health and MRR on one page. One owner, no sign-up.

- `/` → `/dashboard` → `/login` until signed in
- `/dashboard`: MRR (Stripe), and per project: site uptime, latest production deploy (Vercel), CI (GitHub Actions), unresolved errors in the last 24 h (Sentry), database state (Supabase)

## Login

Password (scrypt hash in `OWNER_PASSWORD_HASH`) plus an optional authenticator code (`OWNER_TOTP_SECRET`).
A successful login sets a signed, HTTP-only cookie for 30 days. The proxy guards `/dashboard`, and the page checks the session again itself.

```bash
npm run setup:auth            # prints OWNER_PASSWORD_HASH, SESSION_SECRET, OWNER_TOTP_SECRET
```

- **Sign out everywhere:** change `SESSION_SECRET` and redeploy.
- **Change password:** run `setup:auth` again and replace `OWNER_PASSWORD_HASH`.
- **Brute force:** slow hash, 1 s delay on failure, 5 failures per IP per 15 min per instance. For a hard limit, add a Vercel Firewall rate-limit rule on `POST /login`.

## Adding a project

Add an entry to `projects.config.ts`. Only `slug`, `name`, `stage` and `kind` are required; each other field switches on one check.

MRR is linked to a project when a Stripe subscription (or its price) has `metadata.app = <slug>`, or its product id is listed in `stripeProductIds`. Income Stripe can't see (App Store, client care plans) goes in `manualMrr` (in cents). Unlinked MRR shows on its own row.

How MRR is counted: active and past-due subscriptions, normalised to a month, after coupons. Trials are counted separately; metered prices are skipped and flagged. No currency conversion.

## Data sources

All optional; see `.env.example` for the exact token scopes. Every token is read-only. API answers are cached for 60 s (Stripe 5 min); **Refresh** reloads the page.

The Stripe key must be the factory account's. The Weekly Fifty account is never connected.

## Commands

`npm run dev` · `npm test` · `npm run typecheck` · `npm run build`
