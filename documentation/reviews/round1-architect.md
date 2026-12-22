# Pre-production architecture review, round 1

Reviewer role: system architect. Date: 2026-12-01. Branch `dev` at `3e90abd` plus the uncommitted
work in the tree at the time (a second session was editing `app/api/v1/members`, `app/api/v1/me/evenings`
and `lib/memberNights.js` during the review; those files were only skimmed).

Scope: website (Next 15.5 on Cloudflare Workers via OpenNext, Hyperdrive to PinstripeHQ DB through
PgBouncer), chat server (`chat-server/`, N100 behind a Cloudflare Tunnel), Pinstripe photo API, the Expo
app (`mobile/`). Read-only: code reading, `curl`/`node fetch` against dev.manchestergents.com and the
UAT Worker with the e2e test accounts, and read-only queries on the N100 (pg_stat, PgBouncer config,
container env names). Nothing was deployed, edited (apart from this file) or written to a database. A
few requests were deliberately harmless (a wrong password for `mg_e2e_alfie`, a POST with a made-up
signup id).

Benchmarks used: how Meetup, Eventbrite, Discord and Instagram handle the same problems (member
directories, guest lists, token lifetimes, account verification, rate limits, security headers), and
the owner's constraints: Workers Paid (10M requests and 30M CPU-ms included per month), one N100,
PgBouncer transaction pool `default_pool_size = 10`, `max_db_connections = 30` per database (checked
on the box), Postgres `max_connections = 150`.

---

## Summary: the top 10

| # | Sev | Finding | Where |
|---|---|---|---|
| 1 | High | No security headers at all on Worker responses (no CSP, HSTS, frame-ancestors / X-Frame-Options, nosniff, Referrer-Policy); admin pages can be framed | all routes; `next.config.js` `headers()` |
| 2 | High | One secret (`CHAT_TOKEN_SECRET`) signs both 60-day app tokens and chat tokens and lives on the N100; the chat server doesn't check `kind`. Anyone with N100 access can mint website admin tokens | `lib/chatToken.js`, `app/api/v1/auth/login/route.js:12`, `chat-server/src/hub.js:108` |
| 3 | High | Open sign-up with no verification of email or Instagram handle, instant access, auto-claim of admin-made placeholders by handle, and (in flight) a members wall of up to 1,000 members. For a club whose roster may be sensitive, that's the main privacy exposure | `app/api/register/route.js:139`, `app/api/v1/members/route.js` (uncommitted) |
| 4 | High | dev and UAT hold the real member table and send real email, but are public, have their own (weaker) gates, and a header (`x-mg-client: app`) gives beta access on sign-up | `app/api/register/route.js:93`, KB |
| 5 | High | Announcement emails: 50 sent inside the admin's request, the rest in `waitUntil`, which Workers cuts off 30 s after the response. With ~170 members most of a mail-out can be silently dropped | `lib/adminMessages.js:31-49` |
| 6 | High | Prod schema rollout: about 28 migrations, including a destructive column drop, go onto a prod DB that old Vercel code still reads. That already broke UAT once | `prisma/migrations/20261130120000_*`, UAT-TODO |
| 7 | Medium | Middleware makes up to 3–4 internal HTTP subrequests back into the same Worker (coming-soon, session-version, photo-notice, beta-access) for every page *and every API call*, cached for 10 s per isolate only | `middleware.js:16-27, 147-160, 197-209` |
| 8 | Medium | Each session read costs 3 queries (global version twice, plus the user row) and isn't memoised per request; the client `SessionProvider` and the notification bell add 2 more Worker requests per page view | `lib/auth.js:66,99-108`, `components/Providers.js`, `components/NotificationBell.js:21` |
| 9 | Medium | Open redirect after sign-in: `/login?redirect=//evil.example` sends signed-in members to https://evil.example (confirmed live) | `app/login/page.js:14-24`, `app/register/page.js` |
| 10 | Medium | Legacy unauthenticated write route, live on dev and UAT: `POST /api/event-action-message` fails open when `MAKE_WEBHOOK_TOKEN` isn't set, and it isn't set on the Workers | `app/api/event-action-message/route.js:8-15` |

What's already good: the v1 wrapper is consistent and its error handling is tidy. Admin checks are
present on every admin route; a member token gets 403 on all of them (tested). Public member data goes
through one `PUBLIC_MEMBER_SELECT`, and no email, phone or reference photo reached another member in any
v1 response tested. Reference photos are proxied with an owner/admin check. Cookies are
`__Secure-`/`__Host-`, HttpOnly, Secure and SameSite=Lax. Reset tokens are hashed, single-use and
expire. Per-member `sessionVersion` revocation works for both the app and the website. The dev-only
sign-in deep link is properly gated (`extra.variant` defaults to `production`). The app keeps its token
in SecureStore. The design for maintenance and database-down is sound.

---

## 1. Routes and APIs

### 1.1 Inventory and duplication (Medium, clarity / attack surface)

There are 67 route handlers in three families with two auth styles:

| Family | Count | Auth | Used by |
|---|---|---|---|
| `/api/v1/*` (incl. `/api/v1/admin/*`) | 31 | `v1()` wrapper → `getRequestUser` (bearer or cookie), maintenance + DB-down aware | app, website |
| `/api/admin/*`, `/api/events/*`, `/api/profile*`, `/api/photo-notice/*` | 25 | `requireAuth(role)` or bare `getServerSession` (bearer via `getAppSession`), **no** maintenance/DB-down handling (DB down → 500, not 503) | website and app |
| internal/status (`coming-soon`, `session-version`, `photo-notice`, `beta-access`, `health`) | 5 | none (by design) | middleware, uptime |

Overlaps worth folding together:
- **Admin**: `/api/admin/*` (14 routes) and `/api/v1/admin/*` (12) both back the same admin UI. The app
  calls both. Event editing is split three ways: `PUT/DELETE /api/events/:id`,
  `PATCH /api/events/:id/cover|og`, `GET /api/v1/admin/events/:id`, `POST /api/v1/admin/events/:id/door`.
- **RSVP**: the website uses `POST/DELETE /api/events/:id/signup` and the app uses `/api/v1/events/:id/rsvp`.
  They share `lib/rsvp.js` but have different error shapes and auth paths.
- **Profile**: the website uses both `PATCH /api/profile` (schema without `.max()` limits) and
  `PATCH /api/v1/me` (schema with limits). Two schemas for the same fields will drift.
- **Events list**: `GET /api/events` is **public, unauthenticated, uncached and unbounded** (returns every
  published event row with all columns). `GET /api/v1/events` is member-only. One caller each in web and
  mobile; it looks legacy.
- Dead or near-dead: `/api/event-action-message` (see 1.3), and `/api/admin/home-content` (one web caller).

**Fix:** declare `/api/v1` the only API. Move the remaining `/api/admin/*`, `/api/events/*` and
`/api/profile*` handlers behind `v1(..., { auth: 'admin' })` under `/api/v1/admin/...`. Keep thin
re-exports at the old paths for one app release, then delete them. Make `requireAuth` a shim over
`getRequestUser`, so there's a single place that checks auth, maintenance and DB-down. Remove
`GET /api/events` or make it `v1`.

### 1.2 Open redirect after sign-in (Medium, security) — confirmed

`app/login/page.js:14-24` and the copy in `app/register/page.js` only check `candidate.startsWith('/')`.
`//evil.example/x` passes. Live check, signed in as member A:
`GET /login?redirect=//example.org/x` → `307 Location: https://example.org/x`. The client also does
`router.push(redirectTo)` after sign-in (`components/AuthForm.js:318,693`), so signed-out members are
redirected the same way after typing their password. That's a well-known phishing pattern ("sign in
again" → look-alike page).
**Fix:** reuse `safeNext` from `app/photo-notice/page.js:21` (rejects `//` and `/\`) in one helper in
`lib/`, and use it for `redirect`, `from`, `callbackUrl` and `next` everywhere.

### 1.3 Unauthenticated write route (Medium; low impact, but trivially reachable) — confirmed

`app/api/event-action-message/route.js` only checks the bearer token *if* `MAKE_WEBHOOK_TOKEN` is set.
It isn't in `wrangler.jsonc` or the documented Worker secrets, and on both dev and the UAT Worker
`POST {"signupId":"<made-up>","messageId":"x"}` returns `404 Signup not found` (not 401). Anyone who
knows a signup id can write `actionRequiredMessageId`. If prod is cut over without that secret, the same
happens there.
**Fix:** delete the route (nothing in `dev` calls it, and the Make.com scenario only matters for the old
`main`). If it has to stay for the cutover, fail closed when the token is missing.

### 1.4 Account enumeration on website sign-in (Medium, privacy) — confirmed

`lib/auth.js:39-45` throws `Account not found.` and `Incorrect password.` separately. Live: an unknown
email gives an error page; `mg_e2e_alfie` with a wrong password gives `error=Incorrect%20password.`. The
app login is already correct (`Email, handle or password is incorrect.`). The app login also returns
early without bcrypt when the user is missing, which is a timing oracle. Given how sensitive membership
of the club may be (see 3), "is @handle a member?" shouldn't be answerable.
**Fix:** use one message on both paths, and run `verifyPassword` against a fixed dummy hash when the
user doesn't exist. NextAuth `authorize` should also reject `isPlaceholder` users as the app does
(placeholders have a random password, so this is defence in depth).

### 1.5 Rate limits (Medium)

`RL_LOGIN` is keyed on `ip + identifier` (`app/api/v1/auth/login/route.js:23`, `lib/auth.js:31`). That
stops guessing against one account, but one IP can try one password against every handle (password
spraying), and each attempt costs a bcrypt-12 compare in pure JS. On Workers that's roughly
150–300 ms CPU, so it's also the cheapest way to burn CPU-ms. Not limited at all: `POST /api/auth/reset-password`
(token is 256-bit, so fine), `/api/v1/chat/images` and `/api/v1/me/avatar` (members only, 10 MB each),
public `GET /api/events`, `GET /api/health`, and `POST /api/profile/photo` *without* a session
(anonymous "registration" uploads to Pinstripe, 5/min/IP; see 1.8). Note: the minimum password is 6
characters (`lib/validators.js:24,151`; NIST and most peers use 8+).
**Fix:**
- Add a second login limiter keyed on IP only (e.g. 30/min), alongside the per-account one.
- Add a per-account limiter on forgot-password (stops someone mail-bombing a member).
- Rate-limit uploads per user.
- Add a Cloudflare WAF rate-limit rule on `/api/*` per IP as a coarse backstop (free on the zone).
- Raise the minimum password length to 8.

### 1.6 Sessions: role from the DB on every request, `sessionVersion`, app token lifetime (Medium)

- **Cost/benefit of reading the role from the DB:** worth keeping, because demotion and per-member
  revocation take effect at once, which Discord and Instagram also do server-side. But the current
  shape costs 3 queries per `getServerSession`:
  1. The `jwt` callback calls `getSessionVersion()` every time (`lib/auth.js:66`), although it's only
     needed at sign-in.
  2. The `session` callback calls it again (`:99`).
  3. It then reads the user (`:104`).

  `getServerSession` isn't wrapped in React `cache()`, so a page plus `generateMetadata` plus a child
  server component each pay again. The client `SessionProvider` (no initial `session` prop,
  `components/Providers.js`) fetches `/api/auth/session` on every page load and on every window focus:
  another Worker request and 3 more queries.

  **Fix:**
  - Read the global version only in the sign-in branch of `jwt`.
  - In `session`, use one query: `SELECT u."sessionVersion", u.role, g.value FROM "User" u, "GlobalSetting" g WHERE u.id=$1 AND g.key='sessionVersion'`.
  - Export `const getSession = cache(() => getServerSession(authOptions))` and use it in pages.
  - Pass `session` into `SessionProvider` from the root layout, with `refetchOnWindowFocus={false}`.

  The same single query works for the bearer path (`lib/requestUser.js`, currently 2 queries).
- **App token: 60 days, no refresh, no server-side logout** (`app/api/v1/auth/login/route.js:12`).
  Revocation is only global ("log everyone out") or a per-member password change. Signing out in the app
  doesn't invalidate the token, there's no list of devices, and a stolen token works for 60 days. Peers
  use a short access token with a rotating refresh token, or at least a per-device session row.
  **Fix (cheap):** add `AppSession { id, userId, deviceName, lastSeenAt, revokedAt }`. Put its id (`jti`)
  in the token and check it in the same query as above. Revoke it on sign-out and from an admin's member
  page. Keep 60 days, sliding: re-issue the token when it's under 30 days from expiry.
- The token carries `role`, which the website ignores (good), but the chat server's `auth` uses the DB
  role too (good). Drop `role` from the claims to avoid confusion.
- "Log everyone out" takes up to 10 s per isolate (middleware cache) for the cookie gate, but
  `session` reads the DB each time, so it's effectively immediate. Fine.
- **Chat sockets outlive revocation** (Medium): `chat-server/src/hub.js:479-490` `onUserChanged` reloads
  the user row but never re-checks `sessionVersion`. A global bump doesn't close sockets either. A
  member whose password was reset (or who was removed) keeps receiving and sending on open sockets until
  they reconnect.
  **Fix:** in `onUserChanged`, close connections whose token `uv` no longer matches. On a global version
  change (NOTIFY from `bumpSessionVersion`), close all sockets.

### 1.7 Secrets: app tokens and chat tokens share one key (High)

`lib/chatToken.js` HS256 with `CHAT_TOKEN_SECRET` signs:
- app tokens (`kind:'app'`, 60 days, accepted by every website API, including admin when the user is
  an admin);
- chat tokens (`kind:'chat'`, 1 h).

The chat server (`chat-server/src/hub.js:108`) holds the same secret and accepts any `kind`. The chat
server runs on the N100, a shared Docker host with many other stacks. Anyone who can read that
container's env can mint an app token for an admin's user id and drive `/api/v1/admin/*` and
`/api/admin/*` on prod. Instagram and Discord keep the signing key on the edge that issues tokens and
give satellites only verify capability.
**Fix:**
1. Add a separate `APP_TOKEN_SECRET`, used only by the Worker for `kind:'app'`.
2. Either have the app fetch a 1 h chat token (`/api/v1/chat/token` already exists and accepts bearer),
   or sign chat tokens with Ed25519 (WebCrypto on Workers) so the chat server holds only the public key.
3. Make the chat server reject anything but `kind:'chat'`.

This is a one-off forced re-login for app users. Do it before the store release, not after.

### 1.8 Input validation and uploads (Low–Medium)

- The legacy schemas have no `.max()` on strings (`registerSchema` names, phone, contact method;
  `profileUpdateSchema`). Arrays are unbounded too: `placeholderBatchSchema.users` (`lib/validators.js:112`);
  the zod advisory in npm audit is about exactly this. v1 schemas already cap lengths.
  **Fix:** add `.max()` to every string and array (names 60, phone 30, users 100, etc.).
- Uploads: 5 MB (reference) and 10 MB (chat/room) are checked on `file.size`. The type is checked on
  the client-declared `file.type` only. Pinstripe re-encodes, so that's acceptable.
- **Anonymous uploads:** `POST /api/profile/photo` accepts uploads with no session (stored as
  `memberRef: 'registration'` until sign-up claims them). With 5/min/IP that's a slow but open write into
  Pinstripe's disk.
  **Fix:** have Pinstripe expire unclaimed `registration` photos after 24 h. Add a per-IP daily cap
  (Workers RL `period` can't exceed 60 s, so use KV or a WAF rule).
- **Chat images by URL:** the chat server accepts any `https://` URL as `imageUrl`
  (`chat-server/src/hub.js:328-329`). A member can post a tracking pixel or unmoderated image hosted
  anywhere, and every recipient's app fetches it (their IP leaks to a third party).
  **Fix:** accept only `pinstripe:<id>` refs. The website upload route already returns those.

### 1.9 Authorisation and IDOR spot checks (OK, with notes)

Tested with member A's token: all 13 `/api/v1/admin/*` GETs and the legacy admin GETs return 403.
`/api/v1/members/:id` and `/api/v1/events/:id` return only public fields. The event guest list is empty
unless you're going or are an admin. `/api/v1/me` exposes email, phone and reference photo to self only.
`/api/member-photos/:id` checks owner or admin. Anonymous calls get 401 on v1 except `/content`.

Notes:
- **RSVP capacity race** (Medium on a sell-out night): `lib/rsvp.js:34-63` reads the attendee count and
  then upserts, with no lock. Concurrent RSVPs when a popular night opens can oversubscribe.
  **Fix:** do it in one `$transaction` with
  `SELECT ... FROM "Event" WHERE id=$1 FOR UPDATE` (or a conditional insert counting in SQL).
  Eventbrite-style inventory needs to be atomic.
- `cancelRsvp` hard-deletes the `EventSignup` row (`lib/rsvp.js:96`), which loses `checkedInAt`, the
  history and the waiting-list position, and allows cancelling past nights.
  **Fix:** set `status = 'CANCELLED'` and refuse after `startTime`.
- An admin can delete or demote any other admin, including the last one. Add a "last admin" guard.

### 1.10 CSRF (Low–Medium)

Cookie-auth mutations rely on SameSite=Lax, which blocks cross-*site* POSTs. But dev, uat, www and
any future `*.manchestergents.com` are the same *site*. XSS or a takeover on any subdomain can post to
www with the member's cookie, and routes call `request.json()` whatever the Content-Type. NextAuth's own
endpoints have CSRF tokens; route handlers don't.
**Fix:** in middleware, for non-GET `/api/*` requests that carry the session cookie and no
`Authorization` header, require `Origin` (or `Sec-Fetch-Site: same-origin`) to equal the request
origin. That's ~10 lines and no extra request.

---

## 2. Cost and load

### 2.1 Middleware calls back into the Worker (Medium, cost + latency)

For every request not on the static/internal list, which includes **every `/api/v1/*` call from the
app**, `middleware.js` does an HTTP `fetch` to its own hostname for:
- `/api/coming-soon` (line 147);
- `/api/session-version` (lines 197-209);
- signed-in page views: `/api/photo-notice` (line 89);
- on dev/UAT, members without `betaApprovedAt` in their cookie: `/api/beta-access`, *uncached*. That
  runs a full `getServerSession`, 4 queries.

Each subrequest is another Worker invocation with its own Prisma client and Hyperdrive connection, and
it adds 20–60 ms in series before the page starts rendering. The 10 s cache is a module-level `Map`,
i.e. **per isolate**. At this club's traffic, isolates are mostly cold or short-lived, so most requests
miss. Worst case for a signed-in page view on a cold isolate: 1 page + 3 internal = 4 invocations before
the page's own queries.
**Fix (pick one):**
1. **Best:** store the three settings in one Workers KV key (`site-settings`) written by the admin
   routes that change them. KV reads are edge-cached and cost no DB connection. Middleware reads one key
   via `getCloudflareContext().env`.
2. Or use one internal endpoint `/api/gate` returning all three, cached with the Cache API
   (`caches.default`, keyed by host, 10 s). The cache is then per colo, not per isolate.
3. Skip gate checks that aren't needed: the coming-soon gate is expired on dev
   (`disableAt 2025-12-08`), so short-circuit when it's off. The photo-notice gate isn't needed for
   `/api/*`, and the session version for bearer calls is already checked in `getRequestUser`.

### 2.2 Queries per page view and per app screen (estimates from code)

The DB counter on dev was too noisy to measure single views: about 10–20 transactions/s from other
sessions and the chat servers. These numbers are counted from the code. Warm isolate, signed in.

**Website, typical page (dashboard):**

| Step | Worker requests | DB queries | Pinstripe |
|---|---|---|---|
| Page render: `getServerSession` | 1 | 3 | – |
| Page data (`getEvenings`, covers, met, going) | – | 6–9 | **up to 12** (`nightPhotoCount` per past night, `app/dashboard/page.js:126`) |
| Client `SessionProvider` → `/api/auth/session` | 1 | 3 | – |
| `NotificationBell` → `/api/v1/notifications` | 1 | 3 auth + ~2 | – |
| Cold isolate: middleware subrequests | +2–3 per request above | +1 each | – |
| **Total** | **3 (up to ~10 cold)** | **~17–20 (up to ~25)** | **0–12** |

The admin Messages page is the outlier: `components/admin/MessagesPage.js:36-46` runs 4 `count` queries
per night in a 2-week-back window, plus 2, all in one `Promise.all`. The per-request `pg.Pool` (default
`max` 10, `maxUses: 1`) can open 10 Hyperdrive connections from one page view, the same as PgBouncer's
whole `default_pool_size`.
**Fix:** one `GROUP BY` query (count users by night × status × has-push-token) instead of 4N counts.
Set `max: 3` on the per-request pool in `lib/prisma.js`.

**App:**
- Home: `events?scope=upcoming`, `events?scope=past`, `me`, `content`, `notifications` (+ `chat-nights`)
  is 5–6 requests × (2 auth queries + 1–3 data) ≈ 20–30 queries.
- Profile tab / members wall: **N+1 from the client.** `mobile/src/lib/evenings.js` fetches the past
  list and then up to 16 `/api/v1/events/:id` (4 at a time), ≈ 17 requests and ~70 queries, again on
  every pull-to-refresh.

The uncommitted `GET /api/v1/me/evenings` in the tree replaces this with 3 queries. Ship it, and make
sure the app no longer calls the per-event path.

### 2.3 Pinstripe calls and the fetch cache (Medium)

`lib/memberNights.js:46` and `lib/galleryHighlights.js:15` use `fetch(..., { next: { revalidate: 300 } })`
expecting a 5-minute cache. `open-next.config.ts` is `defineCloudflareConfig({})`, which has **no
incremental cache**, so the Next data cache does nothing on Workers and every call reaches Pinstripe on
the N100. The dashboard is up to 12 calls per view (2.5 s timeout each, in parallel).
**Fix:** configure the OpenNext incremental cache (R2 or KV; KV is fine at this size) so `revalidate`
works. Better still, have Pinstripe return counts for many events in one call
(`/events/counts?slugs=a,b,c`).

### 2.4 Polling (Low, but it adds up)

| Poller | Interval | Cost per tick |
|---|---|---|
| Website `NotificationBell` (every signed-in tab, even hidden) | 3 min | 1 Worker req, ~5 queries |
| Website door list (`components/admin/DoorList.js`) | 30 s, visible only | 1 req (admins only) |
| App door list (`mobile/app/(tabs)/admin/door.js:29`) | 20 s | 1 req (admins only) |
| App maintenance screen | 20 s while shown | `/api/health` = DB ping + Pinstripe HEAD |
| Maintenance page (`lib/maintenancePage.js:73`) | 30 s while open | same |
| Uptime cron (`cloudflare/uptime`) | 5 min | 6 checks; prod/UAT check the full home page |

The bell should pause when `document.visibilityState !== 'visible'`, as the door list does. During an
outage every open client polls `/api/health`, which tries the DB and Pinstripe each time. Cache the
health result for 10 s with `caches.default` and add jitter and backoff (20 s → 60 s) in both maintenance
pollers. Point the uptime checks for prod and UAT at `/api/health?deep=0` rather than the home page.

### 2.5 Caching

- `/_next/static/*` is served `Cache-Control: public, max-age=0, must-revalidate` (live). Hashed assets
  should be immutable. Add `public/_headers` with
  `/_next/static/*\n  Cache-Control: public, max-age=31536000, immutable` (Workers Static Assets honour
  `_headers`). Asset requests are free, but every navigation revalidates every CSS/JS file.
- OG images send `public, s-maxage=3600`, but responses from a Worker aren't stored by Cloudflare's CDN
  unless the Worker uses the Cache API. Every crawler hit regenerates the PNG, which is CPU-heavy. Wrap
  `opengraph-image` with `caches.default` (key on the `?v=` param), or rely on the incremental cache once
  it's configured.
- All HTML is `force-dynamic` and `private, no-store`, including the signed-out home page. Fine at this
  traffic. If the public home page ever gets crawler or link-preview spikes, render a cached signed-out
  variant.
- Hyperdrive query caching is off (correct: it would make session-version reads stale for up to 60 s).

### 2.6 Connections

- Workers: one Prisma client per request with `maxUses: 1` (`lib/prisma.js:66`), so a new Hyperdrive
  connection per query. Hyperdrive pools to PgBouncer, which multiplexes onto at most 10 server
  connections per database and queues the rest. OK at this scale. Cap the per-request pool (`max: 3`) so
  one page can't take the whole PgBouncer pool (see Messages above).
- Chat server: `pg.Pool max 10` per environment plus one LISTEN connection, for dev, UAT and later prod,
  so ~33 direct Postgres connections out of 150. Fine. Each chat message is ~3–4 queries
  (`getAccess`, insert, `pushTargets`).

### 2.7 Requests per active member on the night (estimate)

Assumptions: a 6-hour evening, a member who opens the app ~8 times, views the night twice, RSVPs or
checks the door once, looks at the Profile tab twice; chat over WebSocket.

| | Worker invocations | DB queries | Notes |
|---|---|---|---|
| App user, today | ~100–110 (+30–60 % middleware subrequests) ≈ **130–170** | **~450–600** | Profile tab N+1 is ~35 of those requests |
| App user after fixes 2.1, 2.2, 1.6 | ~60 | ~150 | |
| Website member with a tab open all evening | ~110 (80 bell polls + ~10 page views × 3) ≈ **150+** cold | ~500 | Bell pause on hidden tabs cuts most of it |
| Chat | 0 Worker | ~4 per message sent | N100 only |

For 60 attendees that's ~10k Worker invocations and ~30k queries in an evening: about 1.4 queries/s on
average, 5–10/s when the doors open. Against Workers Paid (10M requests/month included) the money cost
is nil; the real limit is the N100. CPU-ms is dominated by bcrypt on sign-in (fine) and OG image
generation (cache it). The pool will queue rather than fail at this load. The fixes above matter mainly
for latency and for headroom when the app goes to all ~170 members.

### 2.8 Email on Workers (High, reliability)

`lib/adminMessages.js`: 50 emails sent in series (a new SMTP+TLS connection each through
`worker-mailer`, plus a 150 ms pause, ≈ 0.5–1 s each) **inside the admin's request**, so 25–50 s before
the page responds. The rest go into `ctx.waitUntil`, which Workers cancels 30 s after the response:
roughly 30–60 of the remaining ~120 get sent and the rest are dropped without a log line saying which
ones. MXroute also has per-hour sending caps.
**Fix:** use Cloudflare Queues (included in Workers Paid): enqueue one message per recipient and let a
consumer send with retries and record `sentAt` on a `MessageDelivery` row. Or let the chat server on the
N100 do bulk sends from a table. Either way, reply to the admin immediately with "queued".

---

## 3. Platform, identity and data exposure

### 3.1 Security headers (High) — confirmed live

`curl -I https://dev.manchestergents.com/` (and `/login`, `/api/health`, and the UAT Worker) returns no
`Content-Security-Policy`, no `Strict-Transport-Security`, no `X-Frame-Options`/`frame-ancestors`, no
`X-Content-Type-Options`, no `Referrer-Policy` and no `Permissions-Policy`, while sending
`X-Powered-By: Next.js`. Admin screens (make admin, delete member, log everyone out, door list) can be
framed by any site (clickjacking). Without HSTS, the first visit is downgradeable. Without
Referrer-Policy, full URLs (event slugs, reset-password pages) leak to Pinstripe and Instagram links.
Every peer platform sends these.
**Fix:** in `next.config.js` `headers()` for `/:path*`:
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` (add `preload` later);
- `X-Frame-Options: DENY` plus CSP `frame-ancestors 'none'`;
- `X-Content-Type-Options: nosniff`;
- `Referrer-Policy: strict-origin-when-cross-origin`;
- `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`;
- `poweredByHeader: false`.

Start CSP as `Content-Security-Policy-Report-Only` with `default-src 'self'`, `img-src 'self' data:
blob: https://api.pinstripehq.com https://*.pinstripehq.com`, `connect-src 'self'
https://api.pinstripehq.com wss://chat*.manchestergents.com`, `script-src 'self' 'unsafe-inline'`
(Next needs inline bootstrap unless you add nonces) and `style-src 'self' 'unsafe-inline'`. Enforce
after a week of clean reports. The middleware's maintenance page and `NextResponse.redirect`s need the
same headers. Simplest: set them in middleware on every response, or add a Cloudflare zone Transform
Rule so they're also present when the Worker errors.

### 3.2 Membership privacy and identity (High)

Today anyone can:
1. register with any email and any Instagram handle. Neither is verified: no email confirmation, no
   Instagram DM code.
2. If an admin created a placeholder with that handle (door walk-ins, imports), sign-up silently
   **takes over the placeholder row** (`app/api/register/route.js:139-151`), inheriting its attendance
   history, "nights together" and admin notes.
3. Sign in at once and RSVP. Once going, they see the night's full guest list. With the uncommitted
   members wall (`GET /api/v1/members?filter=everyone`, up to 1,000 rows), they see the whole roster:
   names, Instagram handles, avatars, join month and night counts.

Meetup lets organisers require approval and answers before a member sees the member list. Instagram
verifies handle ownership through login. For a Manchester social club whose membership may itself be
sensitive (outing risk), the roster is the asset to protect.
**Fix, in order:**
- Require email verification before RSVP or roster access (a signed link; the reset-token code can be
  reused).
- Add `approvedAt` and make admin approval gate the roster, guest lists and chat. The admin new-member
  alert ("Check their photo") already exists, so this is a button.
- Never auto-merge into a placeholder: queue a "claim" that an admin confirms.
- Rate-limit and page the wall (it pages already, but `MAX = 1000` is read per call).
- Consider showing only first name + avatar to members who haven't been to a night yet.

### 3.3 dev and UAT contain real member data (High)

According to the KB, dev and UAT hold the real ~172-member table and send real emails, and both are
publicly reachable on two hostnames each (custom domain + `*.workers.dev`). Each environment's bugs
(e.g. 1.3, 1.2, the beta gate) are therefore bugs against real people's data. The beta gate on non-prod
can be bypassed at sign-up: `x-mg-client: app` on `POST /api/register` sets `betaApprovedAt`
(`app/api/register/route.js:93,134`). Any web client can send the header.
**Fix:** before prod launch, rebuild dev and UAT from an anonymised copy: hash emails to
`user+<id>@example.invalid`, drop phones and reference photos, replace names, keep the e2e accounts.
Turn off `workers_dev` for the UAT Worker once uat.manchestergents.com moves, or put Cloudflare Access in
front of both test hostnames (free for up to 50 users) so they aren't on the open internet at all.

### 3.4 Chat server origin check doesn't work through the tunnel (Low) — confirmed

Direct to the container, a WebSocket upgrade with `Origin: https://evil.example` gets 401. Through
`wss://chat-dev.manchestergents.com/ws` it gets **101**: the tunnel path changes or removes the Origin,
so `!origin` lets it through (`chat-server/src/server.js:77-81`). Auth is by token in the first message,
so impact is low, but the documented control doesn't hold.
**Fix:** configure the tunnel to preserve `Origin`, or drop the origin check and rely on tokens. Add a
per-IP connection cap (cloudflared + `ws` `verifyClient` counting), since unauthenticated sockets get
10 s each.

### 3.5 Other platform notes

- **Pinstripe CORS:** `GET https://api.pinstripehq.com/api/sites` returned no `Access-Control-*` headers
  for either an allowed or an evil Origin. CORS is presumably applied only on the routes the website
  calls; worth a check on the Pinstripe side that private member-photo routes need the signed token
  regardless of Origin (they appear to: `memberPhotoFileUrl` is signed server-side).
- **Mobile dev-sign-in** (`mobile/src/lib/devSignIn.js`, `app/dev-sign-in.js`): correctly refuses
  unless `extra.variant === 'development'`, and the variant defaults to `production`. The
  `mcrgents.dev` scheme is only registered in dev builds. OK. Keep the unit test in CI.
- **Other dev-only hooks:** `scripts/review-shots.mjs` and `scripts/sim-sign-in.sh` refuse prod hosts;
  `e2e/lib.mjs` refuses prod. `next.config.js` sets `X-Robots-Tag` on test hosts. `IS_PREVIEW` in
  middleware is a Vercel-only flag that fails *open* on settings errors; once Vercel is gone, delete it
  so no environment variable can make prod skip the gates.
- **`requireAuth` and maintenance:** legacy routes don't return 503 in maintenance mode or when the DB is
  down (they 500). The app's "Back shortly" screen only triggers on v1. Folding them into `v1` (1.1)
  fixes this.
- **npm audit** (runtime deps only): 13 issues (12 high, 1 moderate, 0 critical). Mostly build or tool
  chain (`prisma`/`@prisma/config` → `deepmerge-ts`/`effect`, `postcss`, `picomatch`, `source-map-js`,
  `nanoid`). Runtime-relevant:
  - `zod <4.6.6`: memory on oversized collections; fixed in practice by adding `.max()` to arrays (1.8).
  - `nodemailer` via `next-auth`: Node path only; Workers use `worker-mailer`.
  - `preact` (next-auth's email templates).

  `chat-server`: 0. Bump `next-auth` to the latest 4.24.x, run `npm audit fix` for the transitive ones,
  and plan Auth.js v5 or a small custom session as part of the API consolidation.

---

## 4. Data model and migrations for the prod rollout

### 4.1 Rollout order (High, process)

Prod (`manchester_gents_prod`) is still on the September schema behind the old `main` code on Vercel.
The `dev` branch carries all migrations since then, including
`20261130120000_drop_instagram_chat_columns` (drops `Event.groupChatLink`, `Event.thread_id`,
`EventSignup.groupChatAdded`, `EventSignup.chatValidationCode`). Applying those to UAT while UAT ran old
code is exactly what broke UAT on 2026-12-01 (`UAT-TODO.md`; columns re-added by hand, while
`_prisma_migrations` still records the drop).
**Fix: expand → switch → contract.**
1. Move the drop migration out of the main sequence into a later "contract" migration (e.g.
   `2026121x_contract_legacy_columns`), and fix UAT's history with `prisma migrate resolve` so it
   matches.
2. Cutover runbook:
   - `MAINTENANCE_MODE=1` on prod;
   - `pg_dump` (bin/pgdb backup);
   - `prisma migrate status`, then `migrate deploy` (additive only) against the **direct** URL;
   - deploy the Worker; e2e smoke; maintenance off;
   - **days later**, the contract migration.
3. `wrangler.jsonc` prod has `"id": "HYPERDRIVE_ID_PROD"`, a placeholder. Create the Hyperdrive
   config, with caching off and origin = transaction pool, before cutover. `cf.sh` should refuse to
   deploy while that placeholder is there.
4. Prod has no `MAKE_WEBHOOK_*`, `CHAT_TOKEN_SECRET` for a prod chat server (`chat.manchestergents.com`
   isn't set up yet), or Pinstripe CORS entry for the Worker hostname yet. Put them on the cutover
   checklist (and see 1.7 about splitting secrets first).

### 4.2 Schema notes

- **Deprecated photo-consent columns** (`User.generalPhotoConsent`, `groupFaceConsent`,
  `otherFaceConsent`, `taggingConsent`, all `Boolean? @default(false)`): the UI replaced them with the
  photography notice, but `PATCH /api/v1/me` still writes them, `GET` returns them, and admins see them.
  Keeping consent data you no longer act on is a GDPR minimisation problem, and `false` as a default for
  "not answered" is misleading. Either delete them in the contract migration and remove them from the
  API, or keep them deliberately and make the default `NULL`.
- **Door check-in** (`EventSignup.checkedInAt`, `checkedInById` as plain text): fine. Note that
  cancelling deletes the row, and the check-in with it (1.9). Add `@@index([eventId, status])` for the
  door list and guest-list queries.
- **Missing index:** `EventSignup` has only `@@unique([eventId, userId])`. Queries by `userId` (dashboard,
  `pastNightsWhere`, `gentsMetCounts`, the new members wall's night counts) can't use it. Add
  `@@index([userId, status])`.
- `User.email` is `@unique` but case-sensitive. Code lowercases on write, but legacy rows may not be.
  Add a one-off `UPDATE ... SET email = lower(email)` (check for collisions first) and/or a
  `citext`/expression unique index.
- `EventSignup.actionRequiredMessageId`: Make.com only. Drop it together with the route (1.3) in the
  contract migration.
- `GlobalSetting` holds `sessionVersion` as text from `Date.now()`, exposed publicly at
  `/api/session-version`. Not secret, but there's no reason for it to be public: answer only to
  `x-mg-internal` or move it to KV (2.1).

---

## Appendix: commands used

- Headers: `curl -sI https://dev.manchestergents.com/{,login,api/health}` and the UAT Worker root.
- Data exposure: a node script using `e2e/lib.mjs` `login()` as member A, scanning every v1 response for
  `email|phone|profilePhotoUrl|passwordHash|consent|reference` keys. Only `/api/v1/me` (self) and
  `/api/v1/content` (club contact email) matched.
- Enumeration: NextAuth credentials callback with an unknown email vs `mg_e2e_alfie` + wrong password.
- Open redirect: `GET /login?redirect=//example.org/x` with member A's web session cookie → 307 to
  example.org.
- Legacy webhook: `POST /api/event-action-message` with a made-up signup id → 404 (dev and UAT).
- Chat origin: HTTP/1.1 upgrade with `Origin: https://evil.example` via the tunnel (101) and directly to
  the container on the N100 (401).
- PgBouncer settings: `pool_mode = transaction`, `default_pool_size = 10`, `max_db_connections = 30`,
  `max_client_conn = 1000`. Postgres `max_connections = 150`.
