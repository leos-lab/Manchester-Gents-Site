# End-to-end tests

These check what the MCR Gents app does, against a running website and chat server: dev by default, never prod. Two test members, A and B, go through:

- signing in
- events
- RSVPs
- live event chat (typing, no duplicates on retry, delete)
- members
- DMs with block and unblock
- push tokens
- cancelling an RSVP, which takes you out of the chat
- uploads and admin (`admin-uploads.e2e.test.mjs`): chat image through the site, avatar straight to Pinstripe, and an admin creating, editing and deleting an unpublished event
- on Cloudflare: noindex on test sites, favicon and manifest, the password-reset rate limit, and each site talking to its own chat server
- the website's pages (`web-pages.e2e.test.mjs`): signed out, and signed in through the login form (NextAuth credentials): dashboard, profile, members, chat, notifications, events
- the profile page's password change (`profile.e2e.test.mjs`, member B): wrong or short passwords refused, other sign-ins end, the new password works, then it's changed back. An `after` hook puts B's original password back if a test stops half way (or run `node e2e/setup.mjs`). Account deletion isn't tested.
- the app API gaps (`app-gaps.e2e.test.mjs`, 2026-12-01): the members wall (`GET /api/v1/members` filters, pages, search), "Your evenings" (`/api/v1/me/evenings`), nights together on a profile (A and B book the test event, then give their places back), `createdAt`/`photoCount` on event cards, the 60-second private cache header, and that no private member fields leak (also for the admin test member)
- maintenance mode (`maintenance.e2e.test.mjs`): `/api/health` is 200 on a normal site. With `E2E_MAINTENANCE_URL` pointing at a site started with `MAINTENANCE_MODE=1`, `/api/health` and `/api/v1/*` answer 503 `{ maintenance: true }`, which shows the app's "Back shortly" screen.

- the email check at sign-up (`email-verification.e2e.test.mjs`, 2026-12-22): a throwaway member joins, is held back until the address is confirmed, then changes it. The confirmation link only exists in the email, so the test adds its own hashed link to the database `DATABASE_URL` (`.env`) points at. That must be the tested site's own database, and its name must end in `_dev` or `_uat`. The member is deleted at the end.

- supporting the club (`support.e2e.test.mjs`, 2026-12-22): against Stripe's real sandbox. See below.

They are plain `node:test` files with no extra packages (Node 22+).

## Settings

The tests read their settings from `/Volumes/claude/tests/mg-dev-e2e.env`. That file isn't in git; set `E2E_ENV_FILE` to use another one.

| Name | What |
|---|---|
| `E2E_BASE_URL` | Site for `npm run test:e2e`. Default `https://dev.manchestergents.com`. The local runner sets its own. |
| `E2E_EVENT_SLUG` | Test event. Default `e2e-test-event`. |
| `E2E_A_EMAIL`, `E2E_A_HANDLE`, `E2E_A_PASSWORD` | Test member A. |
| `E2E_B_EMAIL`, `E2E_B_HANDLE`, `E2E_B_PASSWORD` | Test member B. |
| `E2E_ADMIN_EMAIL`, `E2E_ADMIN_HANDLE`, `E2E_ADMIN_PASSWORD` | Admin test member, for `admin-uploads.e2e.test.mjs`. Dev and UAT only. |

## First time, and after a database copy

```bash
node e2e/setup.mjs
```

This creates (or resets) the two members, approved for the beta and with confirmed emails, and a published test event on 1 January 2030, in the database `DATABASE_URL` points at. It refuses any database that doesn't end in `_dev` or `_uat`.

## Run

```bash
npm run test:e2e:local   # recommended: this checkout's site and chat server, on the database in .env
npm run test:e2e         # against E2E_BASE_URL (default dev.manchestergents.com)
```

`test:e2e:local` runs `e2e/run-local.sh`:
- It starts `next dev` on :3000 and `chat-server` on :8090. Both use the `.env` database, which must be a dev or UAT one.
- Each run makes its own throwaway chat secret and switches email off.
- It stops both servers at the end, and refuses to start if either port is already in use.
- `bash e2e/run-local.sh --serve` only starts the servers. Use it to try the app in the simulator, built with `EXPO_PUBLIC_API_URL=http://localhost:3000 EXPO_PUBLIC_CHAT_URL=ws://localhost:8090/ws`.

If the settings file is missing, every test that uses A, B or the admin is skipped.

## Supporting the club

`support.e2e.test.mjs` joins, changes the amount, hides the badge, cancels and leaves, and checks each at Stripe. On Stripe's test clocks it goes through a renewal's first hour and a failing card. It takes about five minutes, and also runs alone:

```bash
bash e2e/run-local.sh --serve
E2E_BASE_URL=http://localhost:3000 node --test e2e/support.e2e.test.mjs   # in another terminal
```

- It needs the four `STRIPE_*` settings in `.env` (see "Card payments on the website" in `documentation/ENVIRONMENTS.md`). Without `STRIPE_SECRET_KEY` it's skipped. It refuses a live key, any account but the club's sandbox, and any database not ending in `_dev` or `_uat`.
- The key must be the sandbox's full secret key: the test makes cards, subscriptions and test clocks, which a limited key for the site can't.
- A script can't fill in Stripe's form. The test opens it, then makes the same subscription through Stripe's API with a test card. Try the form itself by hand.
- No webhook is needed: it reads Stripe's own events, signs them with `STRIPE_WEBHOOK_SECRET` and sends them to the site. That only works on a local site, so those tests are skipped against a deployed one. All of them are skipped where support is off.
- **Once dev's Stripe webhook is on, the deployed dev site also acts on these members**, wherever the test runs: Stripe tells it about everyone in the sandbox with stage `dev`. So its database and its alerts are involved, and real admins could be alerted about a test member.
- It makes its own members (`e2e-support-…@example.com`), and removes them and their Stripe customers and clocks at the end. If a run is stopped half way, a later run removes what's over an hour old. Stripe keeps the invoices, ended subscriptions and events of deleted customers.
- Deleting your own account can't finish locally without `PINSTRIPE_MANAGEMENT_TOKEN`, because the photos can't be deleted. The test then only checks that the payments ended. The other leaving tests remove the member as the admin.

> **2026-11-30:** `dev.manchestergents.com` did not accept the test members, even though they exist in `manchester_gents_dev`. The deployed dev site isn't using that database yet (see `documentation/UAT-TODO.md`), so use `test:e2e:local` until it is.

## What it touches

- The tests only RSVP to the test event and chat in its room and in the A–B DM.
- RSVPs send the usual "RSVP" push alert to admins' phones on that site.
- The email check test sends one "New member" push alert to admins.
- No emails are sent by the local runner. Against a deployed test site, the email check test sends up to three, to that site's `EMAIL_REDIRECT_TO`.
