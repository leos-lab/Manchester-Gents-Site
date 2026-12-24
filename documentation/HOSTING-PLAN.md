# Hosting plan: Manchester Gents site (drafted 2026-11-30)

Goal: move the website off Vercel ($24/month, over its CPU limit) to Cloudflare Workers
($5/month), with a maintenance mode so an N100 outage shows a friendly page instead of errors.
Each deploy, server change and prod migration waits for Leo's go-ahead.

**Order (Leo, 2026-11-30):** switch hosting **before** releasing the app. Target mid-December 2026.
1. Phase 1 (port to Workers on `dev`)
2. Phase 2 (maintenance page)
3. Phase 3 (rate limits, simpler on Workers)
4. Phase 5 rollout to dev and UAT
5. New UAT app builds pointed at the Workers sites, then tester round
6. Prod cutover and store release together

`manchestergents.com` DNS is already on Cloudflare.

## Where things stand (checked 2026-11-30)

- Prod (`mg-new`, manchestergents.com) has used `manchester_gents_prod` on the N100 since
  2026-11-07: 176 members, newest sign-up 2026-11-30.
- Database, photos (Pinstripe) and chat are all on the N100. Only the website is on Vercel.
- MG's own Vercel routes used about 12 s of Active CPU in 12 hours, so another Vercel project
  is causing the over-limit warnings.
- Email goes through MXroute SMTP (`heracles.mxrouting.net:465`).

## Phase 0: before the app build (urgent, small)

Status 2026-11-30: items 1 and 2 committed on `dev` (`7dc37cf`, `b1088a5`) and pushed, **not deployed** yet. The maintenance e2e tests pass against a local `MAINTENANCE_MODE=1` site.
- `/api/health` (`lib/health.js`): 200 when the database answers, 503 `{ maintenance: true }`
  when it doesn't or `MAINTENANCE_MODE=1` is set. Photos are reported but never fail it.
- `/api/v1` and every `/api/*` call answer 503 `{ maintenance: true }` when the database is down
  (middleware) or the switch is on. Before this, a database outage redirected API calls to
  `/coming-soon` with 200 HTML, which the app read as success with empty data.
- App: `mobile/src/lib/maintenance.js` + `MaintenanceScreen.js` cover the app with "Back
  shortly", polling `/api/health` every 20 s; any other 5xx triggers one health check.
  `mobile/test/maintenance.test.mjs` (7 tests). Checked in the iOS simulator: it's a full-screen
  modal (above sheets), and screens reload when the site is back.
- Pages still redirect to `/coming-soon` when the database is down; Phase 2 replaces that.

1. App: when `/api/v1` answers 503 `{ maintenance: true }`, show a branded "back shortly"
   screen that retries by itself. Must be in the build submitted to the stores.
2. Website: `/api/health` checks the database and Pinstripe with a 2 s timeout.
3. ✅ e2e tests (`e2e/`, 14 app + 4 maintenance). Still to do: ship the app builds.

## Phase 1: port the site to Cloudflare Workers (on `dev`)

**Status 2026-11-30 (decisions: Next 15 yes; outage = maintenance page only):**
- ✅ Next 15.5 / React 19 (`e940be1`).
- ✅ Prisma 6.19 engine-free client + `@prisma/adapter-pg`; per-request client on the `HYPERDRIVE` binding (`lib/prisma.js`).
- ✅ Email: nodemailer on Node, `worker-mailer` on Workers (`lib/email.js`). Not yet tested against MXroute from a real Worker.
- ✅ `wrangler.jsonc` (Workers `mg-site-dev` / `mg-site-uat` / `mg-site`), `open-next.config.ts`, and `cloudflare/<env>.build.env` for public build settings.
  - `npm run cf:build:<env>` / `cf:deploy:<env>` builds committed code only, and moves `.env` aside during the build.
- ✅ Image optimisation off; `MAINTENANCE_MODE` is read per request.
- ✅ `npm run cf:e2e:local`: the built Worker in local workerd, on the dev DB → **34/36 pass** (2 maintenance skips).
- Upload size 3.5 MB gzip: needs **Workers Paid** (free plan limit is 3 MB).
- ✅ Logged in (Leo); Workers Paid.
- ✅ **Dev Worker live at https://mg-site-dev.leoleung.workers.dev** (dev DB, dev chat).
  - Hyperdrive `mg-dev` (`78c3d0389a424840b4c6839d75996453`).
  - Secrets come from the N100 and 1Password; `NEXTAUTH_SECRET` is new.
  - e2e 34/36 pass (2 maintenance skips), three runs in a row.
  - Reset email sent through MXroute.
- Lessons, for the UAT and prod Hyperdrives:
  - **Turn caching off** (`--caching-disabled true`). Otherwise reads right after a write come back stale.
  - Point Hyperdrive at the **transaction-mode pool** (`manchester_gents_<env>`, the `DATABASE_URL` database), not `_direct`. The `_direct` pools are session mode with 5 connections, and Hyperdrive filled them (PgBouncer `query_wait_timeout`).
  - worker-mailer: import `worker-mailer/dist/index.mjs` (its CommonJS build breaks in a Worker), and pass addresses as `{ name, email }`.
- ✅ **dev.manchestergents.com moved to the Worker** (2026-11-30, Leo's go-ahead). The Vercel CNAME was deleted (it was `7692c999b3cbbb24.vercel-dns-016.com`, DNS-only), and the Worker owns the hostname as a custom domain.
- ✅ Middleware keeps site-wide settings for 10 s per instance; `/events` went from about 0.46 s to about 0.2 s.
- ✅ The Worker hostnames are in chat `ALLOWED_ORIGINS` (dev/uat) and Pinstripe `CORS_ALLOWED_ORIGINS`. Backups are `*.bak-2026-11-30-workers*` on the N100.
- ✅ **UAT Worker ready at https://mg-site-uat.leoleung.workers.dev**: Hyperdrive `mg-uat` (`8d77fe4456c14694b1436eadb1f89c8d`), e2e 34/36. Maintenance mode was also checked on it (`MAINTENANCE_MODE=1` → 503s), then turned off.
  - It runs `dev` code on the UAT database, which works because the code doesn't need the dropped columns.
  - `uat.manchestergents.com` is still on Vercel.
- **Lesson:** Wrangler environments inherit the top-level `routes`. The UAT deploy took over dev.manchestergents.com for about an hour on 2026-11-30, until `"routes": []` was set for uat (prod has its own). An e2e test now checks each site talks to its own chat server.
- [ ] Leo: OK to move `uat.manchestergents.com` (testers use it)? First promote `dev` → `uat`, run migration `20261130120000` on UAT after the switch, then delete the UAT Vercel CNAME and add the custom domain.
- [ ] Prod: Hyperdrive and Worker, at cutover (Phase 5).
- [ ] Cache the middleware's settings lookups (below).
- [ ] Add the Workers hostnames to Pinstripe `CORS_ALLOWED_ORIGINS` and chat `ALLOWED_ORIGINS`.
- Website sessions: `NEXTAUTH_SECRET` can't be read back from Vercel, so the Workers sites get new ones. Members are signed out of the **website** once at cutover; app tokens use `CHAT_TOKEN_SECRET` and are unaffected.

Found in Phase 0: the middleware makes 2–3 internal requests on every page and API call
(`/api/coming-soon`, `/api/session-version`, and `/api/photo-notice` or `/api/beta-access`),
which is why those two routes top Vercel's invocation list. On Workers, read these settings
once and cache them for a few seconds instead.

1. `@opennextjs/cloudflare`, `wrangler.toml`, `cf:deploy` script (pattern from the London York
   storefront).
2. Prisma in driver-adapter mode through Hyperdrive to `db.pinstripehq.com`; test sign-in,
   RSVP, admin, `/api/v1`, chat tokens.
3. Email: keep MXroute, sent from the Worker with `worker-mailer` over port 465, behind a single
   `sendEmail()` function. First step: a test email from a dev Worker. If it fails, use Amazon
   SES directly.
4. Turn off Next image optimisation (Pinstripe already serves sized images).
5. Env vars become Worker secrets; one Worker each for dev, UAT, prod.
6. Add the Workers hostnames to Pinstripe `CORS_ALLOWED_ORIGINS` and chat `ALLOWED_ORIGINS`.

## Phase 2: maintenance mode

**Done 2026-11-30 (`18ff756`):**
- Pages get the branded "Back shortly" page (503, from the mock-up; `lib/maintenancePage.js`) when the database is down or `MAINTENANCE_MODE=1`. It checks `/api/health` every 30 s and reloads itself.
- `/api/*` gets 503 JSON for the app.
- The switch now covers the whole site, not only `/api/v1`.
- A failed settings read is remembered for 5 s.
- Tested on the UAT Worker with the switch on.
- Cached home and event pages were not built (Leo: maintenance page only).


1. The Worker checks `/api/health`, caching the result for 30 s.
2. Database down: pages get a branded maintenance page (503); `/api/v1` gets 503 JSON.
3. Photos down: site stays up with placeholders.
4. Mock-up of the maintenance page before any code.

## Phase 3: protect the open upload routes

Rate limits (Cloudflare rules and/or in the Worker) on:
- `/api/profile/photo` (accepts uploads without sign-in, needed for registration)
- Pinstripe's public upload endpoint (open upload token)
- Pinstripe's gallery list API (public to anyone who knows an event slug)

**Website: done 2026-11-30 (`279716b`)** with Workers Rate Limiting bindings (`lib/rateLimit.js`), per minute because Cloudflare only allows 10 s or 60 s windows:
- photo upload 5/min per IP; sign-up 3/min; password reset 3/min
- sign-in 10/min per IP **and account**, for both the app and website sign-in
- visit counting (`/api/visit`) 60/min per IP (2026-12-24)
- Cloudflare counts approximately: in a test the cut-off came after about 8 requests, then 429s.

**Pinstripe: done 2026-11-30 in Nginx Proxy Manager.**
- Zones are in `custom/http_top.conf`; host 27's Advanced config holds the rules (set through the NPM API).
- Per IP: upload token 10/min (+5 burst), public bulk upload 6/min (+3), gallery listing 300/min (+100). Over the limit returns 429.
- Tested: the 7th token request in a burst got 429, and gallery, sites and London York still work.
- Backup: NPM `database.sqlite.bak-2026-11-30-ratelimit`.

**Original proposal:**
- Website: use the Workers **Rate Limiting binding** (`ratelimits` in `wrangler.jsonc`, keyed by `cf-connecting-ip`) in a small helper called from the three open routes:
  - `/api/profile/photo`: 10 per 10 min per IP
  - `/api/register`: 5 per 10 min
  - `/api/auth/forgot-password`: 5 per 10 min
  - Over the limit, return 429 with a friendly message.
  - On Node (`next dev`), the helper does nothing.
- Pinstripe (api.pinstripehq.com) is on the N100 behind Nginx Proxy Manager, not Cloudflare. Two options:
  - an NPM/Nginx `limit_req` on `/api/public/upload-token` and the gallery list
  - proxy api.pinstripehq.com through Cloudflare (orange cloud) and use a free WAF rate-limit rule
- Questions for Leo: are those numbers OK? For Pinstripe, Nginx limits or Cloudflare proxy?

## Phase 4: secrets out of plain text

Move the Instagram/Discord credentials inlined in `/opt/mg_automations/docker-compose.yml` into
an env file (600, copy in 1Password **Homelab Env Files**). No rotation. Restart needs Leo's
go-ahead.

## Phase 5: rollout

1. dev.manchestergents.com on Workers; test and compare page speed with Vercel.
2. UAT on Workers; point the test app at it; run the e2e tests.
3. Prod: back up `manchester_gents_prod`, merge `uat` into `main`, run prod migrations (Leo's
   go-ahead), switch DNS at a quiet time, keep `mg-new` ready to roll back for a week.
4. Shut the MG Vercel projects down; downgrade or cancel Vercel once the other CPU-heavy
   project is dealt with.

## Gaps found (2026-11-30)

Before UAT moves:
- [x] Uploads on Workers: chat image, avatar, event cover, and gallery set-up (Pinstripe event + upload token) are tested (`admin-uploads`, `moderation` e2e).
- [x] Admin event create, edit and delete (unpublished) is tested, with the admin test member `mg_e2e_admin` (dev and UAT). RSVP reminder and moderation (report → live removal → ban → unban, which runs through `pg_notify` via Hyperdrive and PgBouncer) are tested too. Original item: create or edit an event (sends the "new event" push), RSVP reminders (push, then email for each member: check MXroute's sending limits, because worker-mailer opens a new SMTP connection per email), and chat moderation. This needs an admin test account on dev.
- [x] Rollback steps written down (below).

Before prod cutover:
- [x] (built, not live) **Bare domain → www:** a 308 redirect in the middleware; the prod config in `wrangler.jsonc` has both custom domains and `NEXTAUTH_URL` on www. Original item: Vercel currently redirects manchestergents.com to www. On Workers, add both hostnames as custom domains, plus a redirect rule (Cloudflare Redirect Rule or middleware), and set `NEXTAUTH_URL` to the www address.
- [ ] Check prod's public build settings (`cloudflare/prod.build.env`, coming-soon) against Vercel `mg-new`.
- [ ] Prod chat server (chat.manchestergents.com); Pinstripe CORS and chat `ALLOWED_ORIGINS` for prod.
- [ ] Prod database: back up, then run the 28+ migrations `main` is missing (Leo's go-ahead), then a prod e2e smoke test with read-only checks and no test members.
- [ ] Members are signed out of the website once (new `NEXTAUTH_SECRET`). Instagram automation and Make.com stop on prod (welcome and reminder emails replace them). Tell members.
- [ ] Retire mg_automations once prod runs the new code (Phase 4 becomes simply turning it off).
- [x] Share images now send `Cache-Control: public, max-age=3600`. Original item: share images are generated per request (2–3 s, CPU-heavy). Event images have `revalidate = 0`; consider caching them for an hour.

Small, already missing on Vercel too:
- [x] `/favicon.ico` and `/manifest.webmanifest` added. `/sitemap.xml` added (public pages and published events; e2e events left out).
- [x] Dev, UAT and `*.workers.dev` send `X-Robots-Tag: noindex, nofollow`. Original item: dev and UAT have no `noindex`. robots.txt is Cloudflare's managed one, so search engines can index the test sites.
- [x] **Uptime monitor `mg-uptime`** (`cloudflare/uptime/`):
  - a cron every 5 min checks prod, UAT, dev, Pinstripe and both chat servers
  - emails Leo after two failed checks in a row, and again on recovery
  - status at https://mg-uptime.leoleung.workers.dev
  - Original item: no uptime alerting: nothing tells Leo when the N100 or the site is down. Maintenance mode only covers what visitors see.

## Rollback

- Dev or UAT: in Cloudflare, remove the Worker's custom domain, then recreate the CNAME to Vercel (dev was `7692c999b3cbbb24.vercel-dns-016.com`). Vercel `mg-dev`/`mg-uat` stay deployed until a week after prod moves.
- Prod: keep `mg-new` deployed for a week after cutover; DNS back to Vercel is one record change.

## Later

- Amazon SES (via a `mail.pinstripehq.com` gateway Worker, MXroute as fallback) when
  announcements are wanted: unsubscribe list, batching, images linked from R2.

## Open decisions

- Upgrade to Next 15 during the port? (Suggested: yes, on `dev`.)
- During an outage, show read-only cached home/events pages, or only the maintenance page?
- Go-ahead to start Phase 0.
