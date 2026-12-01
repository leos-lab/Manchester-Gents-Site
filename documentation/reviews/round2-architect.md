# Pre-production architecture review, round 2

Reviewer role: system architect. Date: 2026-12-01. Branch `dev` at `b583fb0` (clean tree). Round 1 was
at `3e90abd`; this review covers `3e90abd..b583fb0` (11 commits, 312 files), with most attention on
`d06fe10` (round 1 architect fixes), `7984c60` (compliance server work), `d3be73b` and `b583fb0`.

Method: code reading, plus live checks against https://dev.manchestergents.com and the UAT Worker
https://mg-site-uat.leoleung.workers.dev using the e2e members through `e2e/lib.mjs`. Read-only on the
N100 (git and container state of `mg-chat`, the NPM rate-limit zones). Scripts are in
`/Volumes/claude/tests/2026-12-01-round2-architect/`.

Writes made, all through the normal API as the e2e members, and all undone:
- RSVP race test on `e2e-test-event` (dev and UAT): capacity set to 1, members A and B RSVP twice
  each at the same moment, both cancelled, capacity put back to `null`. Final state: 0 attendees,
  capacity `null` on both.
- `e2e/hardening.e2e.test.mjs` on dev and UAT (8/8 pass on both). It toggles A's `emailNews` off and
  back on, and re-opens then resolves A's existing report about B (the same row each run, left
  `ACTIONED` as before).

---

## Summary table: round 1 items

| R1 # | Item | Status | Evidence |
|---|---|---|---|
| 1 / 3.1 | Security headers | **Fixed** on pages and API (live, dev and UAT); **not** on `/_next/static/*` (see M5) | `curl -I`; hardening e2e test 1 |
| 2 / 1.7 | One secret for app and chat tokens | **Fixed on dev/UAT, open for prod**: split is live (app token rejected by chat-dev and chat-uat with `bad_token`), but `lib/appToken.js:10` silently falls back to `CHAT_TOKEN_SECRET` (M3). Chat server `kind` check committed, **not deployed** | probe.mjs; N100 container has no `kind !== 'chat'` |
| 3 / 3.2 | Open sign-up, no verification, placeholder takeover, roster | **Open** (H2) | `app/api/register/route.js:72,142` |
| 4 / 3.3 | dev/UAT hold real data; `x-mg-client` beta bypass | **Open, and worse than reported** (H1): the beta gate doesn't cover the API, and the stage is read from a client-controlled header | live: 133 members via a web cookie; `x-forwarded-host` spoof |
| 5 / 2.8 | Announcement emails cut off by `waitUntil` | **Open** (H3) | `lib/adminMessages.js:34-52` unchanged |
| 6 / 4.1 | Prod migration rollout (expand/contract) | **Partly fixed**: `cf.sh` refuses the Hyperdrive placeholder; the drop migration `20261130120000` is still in the main sequence (H4) | `scripts/cf.sh:16-18`, `prisma/migrations/` |
| 7 / 2.1 | Middleware subrequests | **Mostly fixed**: one `/api/gate` call, cached per isolate and per colo; beta-access subrequest still uncached (L7); colo cache is a no-op on `*.workers.dev`; `/api/gate` itself is open and uncached (M6) | `middleware.js:63-90,177-186` |
| 8 / 1.6, 2.2 | Session costs 3 queries, no per-render memo, client refetch | **Mostly fixed**: 1 query per session read (`getMemberSessionState`), `cache()` per render, no refetch on focus. `SessionProvider` still has no initial `session`, so `NavBar`'s `useSession` still costs a Worker request per page view | `lib/auth.js:100-106`, `lib/session.js`, `components/Providers.js` |
| 9 / 1.2 | Open redirect | **Fixed** (live: `//`, `/\`, tab, `https://` all go to `/`) | probe.mjs, hardening e2e test 3 |
| 10 / 1.3 | `/api/event-action-message` | **Fixed** (route deleted; 404 live) | |
| 1.1 | Three API families, duplication; public `GET /api/events` | **Open** (`GET /api/events` still public, unbounded, every column: 9.5 kB live) | `app/api/events/route.js:35-41` |
| 1.4 | Sign-in enumeration and timing | **Fixed** (one message, dummy bcrypt, placeholders refused on the website too) | `lib/auth.js:42-47`, `lib/password.js:16-22`; e2e test 2 |
| 1.5 | Rate limits | **Mostly fixed**: per-IP login limit (`RL_LOGIN_IP` 40/min), per-account reset limit, 8-char new passwords. Uploads still per IP only, not per member; no WAF rule seen | `wrangler.jsonc:28-34`, `forgot-password/route.js` |
| 1.6 | App token: no device sessions, 60 days | **Open** (role removed from the claims: fixed) | |
| 1.6 | Chat sockets outlive revocation | **Fixed in code, not deployed**; account deletion still doesn't close sockets (M7) | `chat-server/src/hub.js:483-497` |
| 1.8 | `.max()` caps, anonymous uploads, chat image URLs | Caps **fixed**; anonymous uploads **open**; image URLs **fixed in code, not deployed** | `lib/validators.js`, `hub.js:333` |
| 1.9 | RSVP capacity race | **Fixed** (live: 4 simultaneous RSVPs for 1 place → exactly 1 confirmed, on dev and UAT). Cancel still hard-deletes (past nights now refused) | `lib/rsvp.js:60-71,101-111` |
| 1.9 | Last-admin guard | **Fixed** | `app/api/v1/admin/members/[userId]/route.js:54-70` |
| 1.10 | CSRF | **Fixed** (live: evil, sibling-subdomain, `null` and `Sec-Fetch-Site: same-site` all 403), with one gap (L1) | probe.mjs |
| 2.3 | Next fetch cache does nothing on Workers | **Open**, and now hit much harder by the app (M2) | `open-next.config.ts:4` |
| 2.4 | Bell polls hidden tabs | **Fixed** (visibility check). `/api/health` and OG caching **open** | `components/NotificationBell.js` |
| 2.5 | `/_next/static` not immutable | **Not fixed** (live: `max-age=0, must-revalidate`) (M5) | |
| 2.2 / 2.6 | Messages page 4N counts; pool `max` | Pool capped at 3 (**fixed**); 4N counts **open** | `lib/prisma.js:55`, `components/admin/MessagesPage.js:36-46` |
| 3.4 | Chat origin check bypassed through the tunnel | **No longer reproduces**: through the tunnel an evil `Origin` now gets 401, an allowed or missing one 101 | curl upgrade, chat-dev and chat-uat |
| 3.5 | `IS_PREVIEW` fail-open; npm audit | **Open** (L10); `next-auth` still `^4.24.15` | `middleware.js:52` |
| 4.2 | Indexes `EventSignup(userId,status)`, `(eventId,status)` | **Fixed** (migration `20261201150000`, dev and UAT) | |
| 4.2 | Deprecated photo-consent columns; email case; `actionRequiredMessageId`; public session version | **Open** (`/api/gate` and `/api/session-version` still publish it) | |

---

## High

### H1. The beta gate on dev and UAT doesn't protect the real member data (confirmed live)

dev and UAT still hold the real member table (133 visible members on the wall). The only thing keeping
non-testers out is the beta gate, and it doesn't hold:

1. **The API isn't gated.** `BETA_PUBLIC_PATH` exempts every `/api/` path (`middleware.js:175`), and
   `getRequestUser` (`lib/requestUser.js:8-22`) and `v1()` never check `betaApprovedAt`. Anyone who
   registers on the open website sign-up gets a cookie that works on every `/api/v1/*` route. Live: a
   website cookie reads `GET /api/v1/members?limit=100` (total 133) on dev and on the UAT Worker.
2. **The stage comes from a client header.** `requestHost()` prefers `x-forwarded-host`
   (`lib/stage.js:12-14`, a Vercel convention). Cloudflare passes it through untouched. Live:
   `curl -H 'x-forwarded-host: manchestergents.com' https://dev.manchestergents.com/events` returns
   `308 → https://www.manchestergents.com/events`, so the middleware believed it was prod. The same
   header makes `POST /api/v1/auth/login` skip its beta check (`app/api/v1/auth/login/route.js:38-44`),
   so a non-tester gets an app token on dev/UAT.
3. `x-mg-client: app` on `POST /api/register` still sets `betaApprovedAt` (`app/api/register/route.js:87`).
4. `stageFromHost` treats `mg-site-uat.leoleung.workers.dev` as **prod** (`lib/stage.js:4-9`), so the
   UAT Worker has no beta gate at all.

**Fix:**
- In `lib/stage.js`, drop `x-forwarded-host`: use `new URL(request.url).host` (or the `host` header) on
  Workers. Make the stage an env var (`SITE_STAGE=dev|uat|prod` in `wrangler.jsonc` `vars`) and stop
  deriving it from the hostname.
- Enforce beta in `getRequestUser` (or `v1()`) when the stage isn't prod: one extra column in the
  `getMemberSessionState` query (`u."betaApprovedAt"`), so it costs nothing.
- Remove the `x-mg-client` shortcut; testers get approved by an admin.
- The lasting fix is still round 1's: anonymise dev/UAT and put Cloudflare Access in front of both test
  hostnames and the `*.workers.dev` URLs.

### H2. Production roster privacy: open sign-up, no verification, placeholder takeover (round 1 #3, open)

Unchanged since round 1. Any email and any Instagram handle can register, sign-up silently takes over an
admin-made placeholder with that handle (`app/api/register/route.js:72,142`), and the account can read
the whole members wall at once (`app/api/v1/members/route.js:60-64`: up to 1,000 members per call with
handles, avatars, join month and night counts). The 18+ checkbox (`ageConfirmedAt`) doesn't change this.

**Fix (unchanged):** email verification before roster or RSVP; `approvedAt` set by an admin to gate the
wall, guest lists and chat; placeholder claims queued for an admin; fewer fields for members who haven't
been to a night yet.

### H3. Announcement emails past the first 50 are still cut off (round 1 #5, open)

`lib/adminMessages.js:34-52` still sends 50 emails inside the admin's request and hands the rest to
`ctx.waitUntil`, which Workers cancels 30 s after the response. The compliance work added an unsubscribe
URL per recipient, which is good, but didn't change the sending model. With ~170 members, most of a
mail-out can still be dropped without a record of who got it.

**Fix:** Cloudflare Queues (one message per recipient; the consumer sends, retries and records
`sentAt` on a `MessageDelivery` row), and reply "queued" to the admin straight away.

### H4. Prod schema rollout still includes the destructive drop (round 1 #6, partly fixed)

`scripts/cf.sh:16-18` now refuses to deploy prod while `HYPERDRIVE_ID_PROD` is a placeholder (good).
But `prisma/migrations/20261130120000_drop_instagram_chat_columns` is still in the main sequence between
additive migrations, and UAT's history still records the drop although the columns were re-added by hand.
`migrate deploy` on prod would drop columns the old Vercel code still reads, before the new Worker is up.

**Fix (unchanged):** move the drop into a later contract migration, `prisma migrate resolve` UAT to
match, and follow the runbook in round 1 4.1. Add `APP_TOKEN_SECRET` (M3) to the cutover checklist.

---

## Medium

### M1. The app can sign a member out after a password change, or on any chat hiccup (regression from the token split)

`mobile/src/context/ChatContext.js:31-43` keeps the chat token for 50 minutes. Changing the password in
the app (`app/api/profile/password/route.js:35-42`) bumps the member's session version and notifies the
chat server **before** the HTTP reply arrives. Once deployed, the chat server closes this device's socket
(`chat-server/src/hub.js:483-492`); `ChatClient` reconnects after 500 ms with the **cached** chat token,
which carries the old `uv`, gets `bad_token`, and `ChatContext.js:52` calls `signOut()`. Whether the
member stays signed in depends on whether `replaceToken` (which restarts the effect) wins that race. On a
slow phone network it often won't, and the screen says "You're still signed in here".

Separately, `mobile/src/lib/chatClient.js:179-181` treats **any** error reply to `auth` as unauthorized.
A database blip on the chat server (`hub.js:104`, `server_error`) therefore signs app users out.

**Fix:**
- In `chatClient.js`, only `code === 'bad_token'` is unauthorized; anything else reconnects with backoff.
- In `ChatContext.js`, on `bad_token` drop `cached` and fetch one fresh chat token. Sign out only if
  `/api/v1/chat/token` itself returns 401 (the API layer already does that).
- Optionally pass the new `uv` in the password reply and skip the close for that device.

### M2. Pinstripe fan-out from the Worker: about 12 uncached calls per screen, and a shared rate limit

`GET /api/v1/events?scope=past` makes up to 12 Pinstripe requests (`app/api/v1/events/route.js:27` →
`lib/nightPhotos.js:25-30`), `GET /api/v1/me/evenings` another 12, and the website dashboard and What's on
up to 12 each (`lib/memberNights.js:49-65`). The code assumes `next: { revalidate: 300 }` caches them, but
`open-next.config.ts:4` has no incremental cache, so every call goes to the N100 (round 1 2.3, still open).
The app now calls the past list far more often:
- the Home and Events tabs on every focus (`mobile/src/lib/useNights.js:19-20`);
- the Profile tab on every focus (`app/(tabs)/profile/index.js:52`);
- **every event detail** (`mobile/src/screens/EventDetail.js:92`), only to pick a cover and "last time
  here".

All Worker subrequests reach `api.pinstripehq.com` (grey-clouded) from Cloudflare egress IPs, and NPM
limits `.../photos` per remote address at 300 requests/min (`pinstripe_list`, `custom/http_top.conf` on
the N100). On a busy night, about 25 app users opening Home in the same minute use up one egress IP's
budget. Then gallery and photo-count calls from the Worker get 429 for everyone behind that IP.

**Fix:**
- Cache the counts on the Worker with the Cache API or KV (key: event slug, 5 min), or configure
  OpenNext's KV incremental cache so `revalidate` works.
- Better: one Pinstripe call for many events (`/events/counts?slugs=a,b,c`).
- Exempt the Worker from `pinstripe_list`: a shared secret header that NPM maps to a separate zone.
- In the app, have `EventDetail` reuse the `useNights` lists (they're already loaded on Home and Events)
  instead of fetching both lists again.

### M3. `APP_TOKEN_SECRET` falls back silently to `CHAT_TOKEN_SECRET` (prod risk)

`lib/appToken.js:10`: `process.env.APP_TOKEN_SECRET || process.env.CHAT_TOKEN_SECRET`. If prod goes live
without the new secret, app tokens are again signed with the key the N100 holds, which is the exact hole
round 1 #2 was about, and nothing says so. Live: the split works on dev and UAT (chat-dev and chat-uat
reject the app token with `bad_token`).

**Fix:**
- Fail closed: no fallback when the stage is prod (or at all, now that dev and UAT have it).
- Have `scripts/cf.sh deploy prod` run `wrangler secret list --env prod` and refuse without
  `APP_TOKEN_SECRET`, `NEXTAUTH_SECRET` and `CHAT_TOKEN_SECRET`.
- For prod, keep a copy in 1Password ("Homelab API Keys"). Recreating the Worker would otherwise sign
  every app user out.

### M4. The unsubscribe link unsubscribes on GET

`app/api/email/unsubscribe/route.js:26-31` turns `emailNews` off on GET. Corporate link scanners and
"safe links" services (Outlook/Defender, Mimecast, Proofpoint) open every link in an email, so members on
those services get silently unsubscribed by the first club email. RFC 8058 puts the one-click action on
POST for this reason.

**Fix:** GET shows a page with a "Turn off emails" button (a small `<form method="post">`). POST does the
change, and the mail app's `List-Unsubscribe-Post` keeps working. The middleware CSRF check doesn't get
in the way: these requests carry no session cookie.

### M5. Hashed static files still revalidate on every load, without security headers (confirmed live)

`next.config.js:63` sets `immutable` for `/_next/static/*`, but Workers Static Assets serves those files
before the Worker runs, so neither `headers()` nor middleware applies. Live:
`/_next/static/css/556f4dae2cfbace7.css` → `cache-control: public, max-age=0, must-revalidate`, with no
HSTS or nosniff.

**Fix:** add `public/_headers`. Use an `immutable` cache rule for `/_next/static/*`, plus
`X-Content-Type-Options: nosniff` for `/*`. (OpenNext copies `public/` into the assets directory; check
after `cf:build` that `.open-next/assets/_headers` exists.)

### M6. `/api/gate` and the old status routes are open, uncached database calls

`/api/gate` (`app/api/gate/route.js:12-31`) is public (`middleware.js:170` lets it straight through), sends
`no-store` and runs 3 queries each time. Only the middleware reads the colo cache, so a client looping on
`/api/gate` reaches the database on every request. `/api/session-version`, `/api/coming-soon` and
`GET /api/photo-notice` are now dead (nothing calls them), but they are still public and each one hits
the database. `/api/health` does a DB ping and a Pinstripe HEAD on every call. The colo cache is also a
no-op on `*.workers.dev` (the Cache API doesn't run there), so the UAT Worker calls back into itself
whenever an isolate's 10 s cache is empty.

**Fix:**
- Delete the three dead routes.
- In the `/api/gate` handler, answer from `caches.default` (same key and TTL as the middleware) before
  touching Prisma.
- Do the same for `/api/health` (10 s).
- Write the colo cache with `ctx.waitUntil(cache.put(...))` (`middleware.js:79`) so the miss path doesn't
  wait for it.
- Add a zone WAF rate-limit rule on `/api/*` as the backstop round 1 asked for.

### M7. A deleted member keeps their open chat connections

`DELETE /api/v1/me` (`app/api/v1/me/route.js:169`) and the admin delete
(`app/api/admin/members/[userId]/route.js:89`) don't send `notifyChat({ type: 'user_changed' })`. The new
`onUserChanged` would close the sockets when the user row is gone (`hub.js:483-492`), but it's never told.
A member removed by an admin keeps receiving the event and community chats they had open until they
reconnect.

**Fix:** call `notifyChat({ type: 'user_changed', userId })` after both deletes (and after admin
demotion, so `isAdmin` in `ready` stays true to the DB).

### M8. Chat server changes are committed but not deployed, and the deploy order matters

The N100 checkout is still at `828c628` (7 Nov). The containers were rebuilt on 30 Nov, but from that
checkout, and they have no `kind !== 'chat'` check. On dev and UAT today:
- `https://` image URLs (tracking pixels) are still accepted;
- password resets and "log everyone out" don't close sockets;
- the chat server still accepts any token kind signed with `CHAT_TOKEN_SECRET`.

The app/Worker side already moved: the app tokens in the current TestFlight builds (UAT iOS 4–6) are now
invalid on the website, and those builds send the app token to chat, which fails.

**Fix:** deploy the chat server after the new app build is out to testers (the new app already fetches
chat tokens, which the old and new servers both accept), then confirm with
`docker exec mg-chat-chat-dev-1 grep -c "kind !== 'chat'" /app/src/hub.js`. Tell testers to update.

### M9. Round 1 Mediums still open (short)

- `SessionProvider` has no initial session (`components/Providers.js`, `app/layout.js:114`), so `NavBar`'s
  `useSession` (`components/NavBar.js:65`) costs one Worker request and one query on every page view. Pass
  `session` from the layout (it's already cached per render by `lib/session.js`).
- Admin Messages page: 4 `count` queries per night (`components/admin/MessagesPage.js:36-46`); now
  serialised over 3 connections, so it's slower rather than heavier. One `GROUP BY`.
- `GET /api/events` public and unbounded (`app/api/events/route.js:35-41`): remove it or move it under `v1`.
- OG images regenerate on every crawler hit (no Cache API).
- App token: no per-device session or revocation on sign-out (round 1 1.6).
- API consolidation (round 1 1.1): `requireAuth`'s bearer path still costs 2 queries
  (`lib/auth.js:135-147`) and gives no 503 when the database is down.

---

## Low

**L1. CSRF check misses NextAuth's chunked cookie names (confirmed).**
`middleware.js:119` matches `next-auth.session-token=` only. NextAuth splits a large session into
`...session-token.0`, `.1`, and reads either form. Live: a cookie renamed to `.0` was accepted as a
session, and a POST with `Origin: https://evil.example` got through to the route (400 from validation,
not 403). Today's tokens are small, so a real cookie wouldn't be chunked, but a long `profilePhotoUrl` or
more claims could change that.
**Fix:** `/(^|;\s*)(__Secure-)?next-auth\.session-token(\.\d+)?=/`.

**L2. The report-only CSP reports nowhere.**
`lib/securityHeaders.cjs:4-16` has no `report-uri`/`report-to`, so violations only show in each visitor's
console. "Enforce after a week of clean reports" can't happen.
**Fix:** add `report-to`, with a `Reporting-Endpoints` header pointing at a small sampled route (or a free
collector). Alternatively, run the e2e page tour in headless Chrome and fail on CSP console messages.
Plan nonces to drop `'unsafe-inline'` from `script-src`.

**L3. HSTS `includeSubDomains` will be sent from the apex on prod.**
The prod Worker owns `manchestergents.com` (`wrangler.jsonc` prod `routes`), and its 308 to www carries
HSTS with `includeSubDomains` (`middleware.js:189,200-205`). That pins every `*.manchestergents.com` to
HTTPS for a year. Before cutover, check every subdomain in the zone (mail/webmail, autodiscover, old
tools) serves HTTPS; otherwise drop `includeSubDomains` on the apex response.

**L4. Reports API.**
- `kind: 'photo'` `targetId` and `eventId` aren't checked (`app/api/v1/reports/route.js:27-35`), so junk
  rows are possible, and each one pushes every admin (5/min per member and IP, on the `RL_UPLOAD`
  binding).
- `content-reports/[reportId]/route.js:21` turns any error, including database down, into 404.
- Reports cascade-delete when the reporter deletes their account (schema `ContentReport.reporter
  onDelete: Cascade`), so moderation history disappears.

**Fix:** check `eventId` exists (and that it has a gallery) for photo reports; let errors other than
P2025 propagate; `onDelete: SetNull` with a nullable `reporterId`.

**L5. RSVP transaction: correct, but long.**
Live, 4 simultaneous RSVPs for 1 place gave exactly one `CONFIRMED` on both Workers. Each RSVP is 5
round trips (BEGIN, `FOR UPDATE`, count, upsert, COMMIT) from the edge to the N100, holding the event row
lock and a PgBouncer server connection (pool 10) throughout. A burst when a popular night opens can fill
the pool for a second or two. Prisma's 5 s interactive-transaction timeout becomes a 500.
**Fix:** one statement: `INSERT ... SELECT ... WHERE (SELECT count(*) ... ) < capacity ON CONFLICT ...
DO UPDATE` (a single round trip, no interactive transaction). Cancel still hard-deletes
(`lib/rsvp.js:110`); switch to `status='CANCELLED'`.

**L6. Needless queries.**
- `/api/v1/chat/token` reads the global version again (`app/api/v1/chat/token/route.js:13`) although
  `getRequestUser` just read it. Return it from `getMemberSessionState` and reuse it (2 → 1 query per
  chat token).
- `requireAuth` bearer: 2 → 1 (`lib/auth.js:140-142`).

**L7. The beta-access subrequest is uncached** (`middleware.js:177-186,275-282`). A member approved after
signing in has no `betaApprovedAt` in their cookie, so every page view on dev/UAT makes one extra Worker
call plus 2 queries until they sign in again. It goes away with H1's fix (beta in the one session query).

**L8. Website chat gives up on a network blip.** `components/chat/ChatApp.js:215-221` returns `null` when
the token fetch fails or returns 503, and `ChatClient` treats `null` as unauthorized: chat stays dead
until a reload. Throw on non-401 so the client retries (as the app copy does).

**L9. The client can set `photoNoticeAgreedAt` in its own cookie** (`lib/auth.js:90-92`, pre-existing).
`useSession().update({ photoNoticeAgreedAt })` skips the photography-notice gate without agreeing. Only
the member's own gate is affected, but the cookie should take the date from the DB on `update`.

**L10. `IS_PREVIEW` still makes the gates fail open** (`middleware.js:52,95,109,223`). Vercel-only; delete
it now that dev and UAT are Workers.

**L11. Key reuse.** Unsubscribe links (1 year) and session-refresh proofs are HMAC'd with the raw
`NEXTAUTH_SECRET` (`lib/unsubscribe.js:12`, `lib/sessionVersion.js:50`). Kinds are checked, so there's no
confusion today. Derive per-purpose keys (`HMAC(NEXTAUTH_SECRET, 'unsubscribe')`) so a future helper
can't mix them up.

**L12. Venue Wi-Fi on the night.** Per-IP limits shared by everyone on the venue's NAT:
- `RL_UPLOAD` 5/min (`/api/profile/photo`);
- Pinstripe's `pinstripe_upload` 6/min and `pinstripe_token` 10/min (direct from phones).

Twenty members uploading photos after a night on the same Wi-Fi will see 429s. Key app uploads by member
(token) rather than by IP.

---

## What's good in the new code

- `getMemberSessionState` (`lib/sessionVersion.js:17-26`) is the right shape: one parameterised query,
  role from the DB, both versions checked; used by the cookie and bearer paths.
- `lib/session.js` + `cache()` is used by every page; no page calls `getServerSession` directly any more.
- The CSRF check is cheap and correct for the common cases (live: evil, sibling subdomain, `null`
  origin, `Sec-Fetch-Site: same-site` all refused; same-origin passes).
- `safeNext` is thorough (`//`, `/\`, control characters, origin check), tested, and used for every
  redirect parameter.
- `verifyPasswordOrDummy` closes the timing side channel; the website and app give one message.
- The RSVP lock works through Hyperdrive and PgBouncer (tested live twice).
- The per-request pool cap (`max: 3`) stops one page from taking PgBouncer's pool.
- The chat server changes (chat-only tokens, closing sockets on revocation, `pinstripe:` images only) are
  right and tested; they just need deploying (M8).
- The unsubscribe token only ever turns emails off, is kind-checked, and the page has no reflected input.
- The members wall endpoint is 3 queries + 1 for auth, and only returns public fields.

---

## Requests and queries, re-estimated

Counted from code; warm isolate, signed in. "Auth" is now 1 query on both paths (`requireAuth` bearer
is 2). The middleware gate costs nothing on an isolate or colo cache hit. On a miss it costs one extra
Worker invocation and 3 queries, at most once per 10 s per isolate (per colo on custom domains; every
isolate miss on `*.workers.dev`).

**Website**

| Page | Worker requests | DB queries | Pinstripe | Round 1 |
|---|---|---|---|---|
| Dashboard: render (session 1 + data 8–10 + covers 1–2) | 1 | 10–13 | up to 12 | |
| `NavBar` `useSession` → `/api/auth/session` | 1 | 1 | – | |
| Bell → `/api/v1/notifications` | 1 | ~3 | – | |
| **Total** | **3** (+1 on a gate miss) | **~14–17** | **0–12** | 3 (up to ~10), 17–25 |
| After M9 (session passed from the layout) | 2 | ~13–16 | 0–12 | |

Note: Workers allow 6 simultaneous outbound connections per invocation. On the dashboard, 3 DB
connections plus 12 Pinstripe fetches queue for those slots, so some photo counts hit their 2.5 s timeout
and come back empty. Caching the counts (M2) fixes this too.

**App (per screen focus)**

| Screen | Requests | DB queries | Pinstripe |
|---|---|---|---|
| Home (upcoming, past, bell; content once per launch) | 3 | ~7 | 12 |
| Events tab | 3 | ~7 | 12 |
| Event detail (event + both lists again) | 3 | ~9 | 12 |
| Profile (me, evenings [3 min cache], both lists, next night, bell) | 5–6 | ~15 | 12–24 |
| Members wall, per page | 1 | 4 (reads up to 1,000 rows each page) | – |
| Chats (chat nights, bell) | 2 | ~5 | – |
| Chat token (every 50 min, or on a fresh connection) | 1 | 2 | – |

**One app user, one evening** (8 Home opens, 2 event details, 2 Profile views, 1 RSVP, ~6 chat tokens,
4 chat list views):
- ≈ **55–60 Worker requests** and **≈ 140 queries** (+10–30 % gate misses). That is down from 130–170 and
  450–600 in round 1, and on the "after fixes" target.
- **Pinstripe: ≈ 190 requests per user**, all from Worker egress IPs (M2).

For 60 attendees: ~3.5k Worker invocations, ~8.5k queries (~0.4/s on average, 3–5/s when the doors
open), and **~11k Pinstripe calls**. Workers cost is nil on Workers Paid. The database has headroom.
Pinstripe (and its NPM per-IP limit) is now the bottleneck; with M2 fixed it drops to well under 1k.

---

## Summary

Round 1's fixes are real. All but one of the top-10 code items are fixed on dev and UAT and pass live
checks: headers, token split, open redirect, legacy route, enumeration, CSRF, session queries, RSVP
race. The exception is the announcement-email cutoff (H3), which hasn't changed. Per-user Worker and DB
cost is about a third of round 1.

What stands between this and production:
1. **H1/H2:** the roster is open. On dev/UAT, the beta gate doesn't cover the API and trusts a
   client-sent `x-forwarded-host` (both confirmed live). On prod, there's no verification or approval
   before a new account sees all members.
2. **H3/H4:** email batching on `waitUntil` and the destructive migration in the main sequence are
   unchanged.
3. **M1:** a regression from the token split: a cached chat token can sign the app user out right after
   they change their password, and any chat auth error signs them out.
4. **M2:** the app now makes ~12 uncached Pinstripe calls per screen from shared Cloudflare IPs, which
   will run into NPM's per-IP limit on a busy night.
5. **M3/M8:** the prod token split depends on a secret that silently falls back; the chat server half of
   the fix isn't deployed.

Smaller items: unsubscribe on GET (M4), static asset headers (M5, needs `public/_headers`), the open
`/api/gate` (M6), deleted members keeping chat sockets (M7). Round 1's chat-origin finding (3.4) no
longer reproduces.
