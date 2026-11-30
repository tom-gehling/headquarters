# HQ: tomgehling.com

Tom's private dashboard: every project's health and MRR on one page. Dark only. One owner, no sign-up.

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

## Where projects come from

HQ finds them itself on every load (cached 5 minutes):

- **GitHub:** your own repos pushed in the last 120 days (`HQ_MAX_AGE_DAYS`). Forks, archived repos, template repos, this repo, your profile repo and anything named Weekly Fifty are skipped; Weekly Fifty is never queried.
- **Stripe:** active products. A product joins a repo when its `metadata.app` is the repo name, or its name starts with the repo name ("LockIn Pro" → `LockInApp`). Otherwise it becomes its own project (e.g. "Website care plan").
- Each project is then matched by name to its **Vercel** project (and production domain, used for the uptime check), **Sentry** project and **Supabase** project. "LockInApp" and "LockIn" count as the same name.

**Stage:** a `stage-live`, `stage-preview`, `stage-testflight`, `stage-building` or `stage-parked` topic on the repo, or an override; otherwise Live if it earns MRR, Building if pushed in the last 30 days, else Parked.

**Overrides** (`projects.config.ts`): rename, hide (`hide: true`), set a stage or URL, add `manualMrr` (cents per month) for App Store or other income Stripe can't see, or add a project with no repo or product yet (`extraProjects`).

**MRR** goes to a project through the subscription's or price's `metadata.app`, or through its product. How it's counted: active and past-due subscriptions, normalised to a month, after coupons. Trials are counted separately; metered prices are skipped and flagged. No currency conversion. Anything unmatched shows on its own row.

## Data sources

All optional; see `.env.example` for the exact token scopes. Every token is read-only. API answers are cached for 60 s (Stripe 5 min); **Refresh** reloads the page.

The Stripe key must be the factory account's. The Weekly Fifty account is never connected.

## Commands

`npm run dev` · `npm test` · `npm run typecheck` · `npm run build`
