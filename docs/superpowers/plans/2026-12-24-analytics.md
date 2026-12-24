# Analytics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Count website visits, sign-ins by iPhone app, Android app or web, and app update take-up for Manchester Gents, and show them to Leo in a first piece of the PinstripeHQ portal.

**Architecture:** The club's site records everything in its own database through small best-effort helpers in `lib/analytics/`. The update server posts what phones already tell it to the club's site in batches. A private address returns one JSON report, which a server-rendered page on pinstripehq.com (behind Cloudflare Access) shows without storing.

**Tech Stack:** Next.js 15 on Cloudflare Workers (OpenNext), Prisma 6 on Postgres, Workers KV, Expo SDK 58 (`expo-updates`), Node 22 update server, `node --test`. Portal: Next.js 16 on OpenNext, `jose`.

**Spec:** `docs/superpowers/specs/2026-12-24-analytics-design.md`

**Four parts, each shippable on its own:** 1 website counting (Tasks 1–8), 2 app counting (9–13), 3 the numbers (14–16), 4 the portal page (17–21, in the `leos-lab/PinstripeHQ` repo).

## Global Constraints

- Work on `dev`. **Every deploy, migration on a shared database, KV namespace, secret, DNS/Access change, app update on `production` and store change needs Leo's OK at that moment.** The local `.env` points at the shared dev database.
- Counting is best effort: a missing table, a failed write or an unset secret never breaks or slows a sign-in, a page or an app update.
- Never stored: IP address, User-Agent, device make, model, name or ID. Visits hold a date, never a time, and never a member.
- No cookies and no storage on the visitor's device, apart from the opt-out choice.
- The privacy policy is true at every release: wording ships in the same deploy as the counting it describes.
- App sign-ins and update checks stay off on live until Task 13. Dev and UAT can have them at once.
- Never add a column to `User`: sign-in reads every column, so code deployed before the migration would break it. New tables only.
- No new native module and no change to `mobile/app.config.js` before Task 13: either changes the app's runtime version.
- Member-facing copy: UK English, sentence case, curly apostrophes. This repo is public: no member details, addresses or secrets in it.
- Days are UK days (`Europe/London`). "In use" and "active" mean the last 30 days. Visits are kept 13 months; sign-ins and installs 12 months after last use.
- Commit by path (the tree has unrelated changes). End commit messages with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

- An in-app browser (Instagram's) with `localStorage` blocked: the visit is still counted and nothing errors on the page. (Task 6)
- The app opens and asks for `/me` twice at once with an old token: one sign-in row, not two. (Task 9)
- An account is claimed by a new person, or deleted while a request is being noted: the earlier person's sign-ins are gone, and nothing errors. (Task 4)
- The code is live before its migration, or the KV binding is missing: people can still sign in, and pages load. (Tasks 4, 5)
- A visit at 00:30 in British Summer Time: it counts for the UK day, not the day before. (Task 2)

## Files

| File | Holds |
|---|---|
| `prisma/schema.prisma`, `prisma/migrations/20261224120000_analytics/` | the tables |
| `lib/analytics/settings.js` | what's switched on |
| `lib/analytics/clean.js` | pure tidying: page patterns, sources, device, bots, UK day |
| `lib/analytics/visitorCode.js` | the daily random value and one-way code |
| `lib/analytics/afterReply.js` | work done after the reply |
| `lib/analytics/daily.js` | once-a-day totals and clean-up |
| `lib/analytics/signIns.js` | recording sign-ins |
| `lib/analytics/visits.js` | saving a visit and a "joined" |
| `lib/analytics/appChecks.js` | saving what the update server sends |
| `lib/analytics/sums/*.js`, `lib/analytics/report.js` | the numbers |
| `components/VisitCounter.js`, `components/VisitSwitch.js`, `lib/visitChoice.js` | the browser side |
| `mobile/src/lib/appStats.js` | what the app says about itself, and its switch |
| `update-server/src/checks.js` | noting and batching update checks |

---

# Part 1: website counting

### Task 1: The tables

**Files:** Modify `prisma/schema.prisma`, `test/helpers/site.mjs`. Create `prisma/migrations/20261224120000_analytics/migration.sql`.

**Interfaces — Produces** (exact names used by every later task):

```prisma
enum SignInKind { IPHONE_APP ANDROID_APP APP WEB } // APP: the app, type unknown

model SignIn {
  id         String     @id @default(uuid())
  user       User       @relation(fields: [userId], references: [id], onDelete: Cascade)
  userId     String
  kind       SignInKind
  osVersion  String?    // "iOS 27.2", "Android 16"
  appVersion String?    // "1.0.0 (5)"
  signedInAt DateTime   @default(now())
  lastUsedAt DateTime   @default(now())
  endedAt    DateTime?
  @@index([userId])
  @@index([lastUsedAt])
}
// A member who asked us not to keep how they sign in. Set by hand.
model SignInOptOut { userId String @id; user User @relation(fields: [userId], references: [id], onDelete: Cascade); createdAt DateTime @default(now()) }
model ActivityDay { day DateTime @id @db.Date; webOnly Int; appOnly Int; both Int }
// uuid(), not cuid(): a cuid holds the time it was made.
model PageVisit {
  id String @id @default(uuid()); day DateTime @db.Date; visitor String; page String
  referrer String?; source String?; medium String?; campaign String?; content String?; country String?; region String?; city String?; device String
  @@index([day])
}
model WebJoin { id String @id @default(uuid()); day DateTime @db.Date; referrer String?; source String?; medium String?; campaign String?; @@index([day]) }
model AppInstall {
  id String @id; platform String; runtimeVersion String; updateId String?; builtIn Boolean; onLatest Boolean
  failedUpdateIds String[] @default([]); firstSeenAt DateTime @default(now()); lastSeenAt DateTime @default(now())
  updates AppInstallUpdate[]
  @@index([lastSeenAt])
}
model AppInstallUpdate { installId String; install AppInstall @relation(fields: [installId], references: [id], onDelete: Cascade); updateId String; firstSeenAt DateTime @default(now()); @@id([installId, updateId]) }
model AppUpdate { id String @id; platform String; runtimeVersion String; publishedAt DateTime; message String }
```

(One field per line in the real file.) `User` gains only the relations `signIns SignIn[]` and `signInOptOut SignInOptOut?`.

- [ ] **Step 1:** Edit the schema. Write the SQL with `git show HEAD:prisma/schema.prisma > "$SCRATCH/old.prisma" && npx prisma migrate diff --from-schema-datamodel "$SCRATCH/old.prisma" --to-schema-datamodel prisma/schema.prisma --script`.
- [ ] **Step 2:** Check the SQL only has `CREATE TYPE`, `CREATE TABLE`, `CREATE INDEX` and `ADD CONSTRAINT`: `grep -E '^(ALTER TABLE "User"|DROP)' migration.sql` prints nothing.
- [ ] **Step 3:** Add `signIn`, `signInOptOut`, `activityDay`, `pageVisit`, `webJoin`, `appInstall`, `appInstallUpdate`, `appUpdate` to the in-memory `db` and to `reset()`. `signIn`'s defaults: `signedInAt` and `lastUsedAt` now, `endedAt`, `osVersion`, `appVersion` null. Add the filters `gt` and `lte`, and `createMany({ data, skipDuplicates })`.
- [ ] **Step 4:** `npx prisma validate && npx prisma generate && npm run test:unit` — all pass. Commit "Analytics: the tables".

### Task 2: Tidying what comes in

**Files:** Create `lib/analytics/settings.js`, `clean.js`, `visitorCode.js`, `afterReply.js`; `test/analyticsClean.test.mjs`, `test/visitorCode.test.mjs`.

**Interfaces — Produces:**
- `countingOn(): boolean` — false when `process.env.ANALYTICS_OFF` is `1`. `appCountingOn(): boolean` — `countingOn()` and `process.env.COUNT_APPS === '1'`. Both read the environment on each call (Workers set it after modules load).
- `ukDay(now = new Date()): string` `'YYYY-MM-DD'`; `dayDate(day: string): Date` (UTC midnight, for `@db.Date`).
- `pagePattern(pathname): string | null`; `cleanTag(value): string | null`; `referrerSite(url, ownHost): string | null`; `deviceFrom(userAgent): 'phone' | 'tablet' | 'computer'`; `isBot(userAgent): boolean`.
- `visitorCode({ ip, userAgent, day }): Promise<string>`.
- `afterReply(work: () => Promise<any>): void` — `ctx.waitUntil` on Workers (as `lib/adminMessages.js`), started and not awaited elsewhere; logs `error.code || error.name`, never throws. `settled(): Promise<void>` — for tests, resolves when everything started has finished.

- [ ] **Step 1: Failing tests**

```js
test('pages are saved as patterns, never a handle, room or token', () => {
  assert.equal(pagePattern('/members/alfie_1'), '/members/[handle]');
  assert.equal(pagePattern('/chat'), '/chat');
  assert.equal(pagePattern('/chat/abc123'), '/chat/[room]');
  assert.equal(pagePattern('/events/spring-social/'), '/events/spring-social');
  assert.equal(pagePattern('/events/spring-social/photos'), '/events/spring-social/photos');
  assert.equal(pagePattern('/events/Bad Slug%20<x>'), 'other');
  assert.equal(pagePattern('/reset-password?token=abc'), '/reset-password');
  assert.equal(pagePattern('/anything-else/abc'), 'other');
  for (const p of ['/admin', '/admin/members', '/events/spring-social/admin', '/events/spring-social/admin/door', '/api/visit', null]) assert.equal(pagePattern(p), null);
});
test('tags are short and plain', () => {
  assert.equal(cleanTag('  Instagram Bio '), 'instagram bio');
  assert.equal(cleanTag('x'.repeat(200)).length, 60);
  assert.equal(cleanTag('someone@example.com'), null); // an address isn't a campaign
  for (const v of ['', '   ', undefined, 5]) assert.equal(cleanTag(v), null);
});
test('a referrer keeps only the site, and never our own', () => {
  assert.equal(referrerSite('https://l.instagram.com/?u=secret', 'www.manchestergents.com'), 'instagram.com');
  assert.equal(referrerSite('https://www.google.co.uk/search?q=x', 'www.manchestergents.com'), 'google.co.uk');
  assert.equal(referrerSite('android-app://com.instagram.android/', 'www.manchestergents.com'), 'com.instagram.android');
  assert.equal(referrerSite('https://manchestergents.com/events', 'www.manchestergents.com'), null);
  assert.equal(referrerSite('not a url', 'www.manchestergents.com'), null);
});
test('the UK day, in summer too', () => {
  assert.equal(ukDay(new Date('2027-06-30T23:30:00Z')), '2027-07-01');
  assert.equal(ukDay(new Date('2027-01-01T23:30:00Z')), '2027-01-01');
});
test('bots, and Instagram’s browser isn’t one', () => { /* Googlebot, bingbot, HeadlessChrome, facebookexternalhit, mg-uptime, '' → true; an Instagram iPhone UA and desktop Safari → false */ });
test('phone, tablet or computer', () => { /* iPhone and "Android … Mobile" → phone; iPad and Android without "Mobile" → tablet; Macintosh, Windows → computer */ });
// visitorCode.test.mjs: workerEnv.VISIT_SALT is a Map-backed { get, put } that records expirationTtl
test('the same person on one day has one code; the next day another', async () => { /* equal for same ip+UA+day; different for another ip, another UA, another day; matches /^[\w-]{22}$/ and contains neither input */ });
test('the random value lasts two days at most, and tomorrow’s is made ahead', async () => { /* put called for day and day+1, expirationTtl 172800 and 259200; a second call puts nothing */ });
test('no KV: still a code', async () => { /* workerEnv empty → a code, stable within the process */ });
```

- [ ] **Step 2:** `node --test test/analyticsClean.test.mjs test/visitorCode.test.mjs` fails with "No such file".
- [ ] **Step 3:** Implement. Allowed fixed pages are the non-admin routes in `app/` (list them in `clean.js`; a test compares the list with the folders so a new page can't be forgotten). A slug is `/^[a-z0-9-]{1,80}$/`. Strip `www.`, `l.`, `lm.` and `m.` from referrers. The code is the first 22 characters of base64url HMAC-SHA256 with key = the day's random value, message = `ip + '\n' + userAgent`. **The random value lives only in Workers KV** (binding `VISIT_SALT`, key = the day, 32 random bytes) with an expiry, and in memory. Never in Postgres: nightly backups would keep it for 60 days.
- [ ] **Step 4:** Tests pass. Commit "Analytics: tidying visits, and a daily visitor code".

### Task 3: Once a day

**Files:** Create `lib/analytics/daily.js`, `lib/analytics/sums/kinds.js`, `test/analyticsDaily.test.mjs`.

**Interfaces — Produces:**
- `inUse(row: SignIn, now): boolean`: not ended, `lastUsedAt` within 30 days, and for `WEB` also `signedInAt` within 30 days **or** `lastUsedAt >= signedInAt + 30 days` (its cookie was renewed after all).
- `kindTotals(rows: SignIn[], now): { webOnly, appOnly, both }`, counting members, not rows.
- `COUNTED_MEMBER(): Prisma.UserWhereInput` — `{ isTest: false, isPlaceholder: false, email: { notIn: [...] } }`, the list from the Worker secret `ANALYTICS_SKIP` (comma-separated, lower case).
- `runDaily(now = new Date()): Promise<boolean>` — true for the one caller that did the day's work.

- [ ] **Step 1: Failing tests:** `inUse` for a web row signed in 31 days ago and last used 20 days ago (false), last used today (true), an app row signed in 200 days ago and used yesterday (true), an ended row (false). `kindTotals` for one member with two web rows and one iPhone row is `{ webOnly: 0, appOnly: 0, both: 1 }`. `runDaily` twice on one day returns `[true, false]` and leaves one `ActivityDay`; a test member and one in `ANALYTICS_SKIP` aren't in it; it deletes a visit and a join from 13 months and a day ago, a sign-in and an install last used 12 months and a day ago, and keeps ones a day younger.
- [ ] **Step 2:** See them fail. **Step 3:** Implement: claim the day by creating the `ActivityDay` row with zeros (a unique-key error, `P2002`, means someone else has it), then clean up, then fill in the totals. Remember the day in memory so an instance asks once. **Step 4:** See them pass. Commit "Analytics: daily totals and clean-up".

The club's site has no scheduled job, so `runDaily` runs after the first counted visit or sign-in of each day (Tasks 4 and 5).

### Task 4: Website sign-ins

**Files:** Create `lib/analytics/signIns.js`, `test/signIns.test.mjs`. Modify `lib/auth.js`, `lib/requestUser.js`, `lib/sessionVersion.js`, `app/api/profile/password/route.js`.

**Interfaces — Produces:**
- `startSignIn({ userId, kind, osVersion = null, appVersion = null, id }): Promise<string | null>` — the row's id; null if counting is off, the member opted out, or anything fails. With `id`, creates that row once and returns the same id if it exists.
- `noteUse({ id, app }): void` — after the reply; `app` is null for the website, or `{ osVersion, appVersion, off }` (Task 9).
- `endSignIn(id): Promise<void>`, `endSignIns({ userId, keepId }): Promise<void>` (no `userId`: everyone), `forgetSignIns(userId): Promise<void>`. None of them throws.
- `getRequestUser()` and the NextAuth session both gain `signInId: string | null`.
- `bumpUserSessionVersion(userId, { keepPushToken, keepSignInId })`.

- [ ] **Step 1: Failing tests**

```js
test('signing in saves a row, and nothing about the browser', async () => {
  const id = await startSignIn({ userId: user.id, kind: 'WEB' });
  assert.deepEqual(Object.keys(db.signIn.rows[0]).sort(), ['appVersion', 'createdAt', 'endedAt', 'id', 'kind', 'lastUsedAt', 'osVersion', 'signedInAt', 'userId']); // createdAt: the test table's own
  assert.equal(db.signIn.rows[0].id, id);
});
test('no table yet: sign-in goes on without it', async () => { /* db.signIn.create throws { code: 'P2021' } → startSignIn returns null */ });
test('opted out, or counting switched off: no row', async () => { /* signInOptOut row → null; ANALYTICS_OFF=1 → null */ });
test('last used moves at most every 5 minutes, and never on an ended row', async () => { /* two noteUse calls → one updateMany; row with lastUsedAt 4 min ago unchanged, 6 min ago updated; ended row unchanged */ });
test('a member deleted in between: no error', async () => { /* noteUse with an unknown id, await settled() */ });
test('changing the password ends the others and keeps this one', async () => { /* through the real route, website session with signInId */ });
test('a reset link, and "log everyone out", end them all', async () => { /* bumpUserSessionVersion(user.id) → every row of theirs has endedAt, another member's doesn't; bumpSessionVersion() → everyone's does */ });
test('an account claimed by someone new keeps none of the earlier sign-ins', async () => { /* signOutForGood → no rows */ });
```

- [ ] **Step 2:** See them fail. **Step 3:** Implement and wire up:
  - `lib/auth.js`: in `jwt`, `if (user) token.signInId = await startSignIn({ userId: user.id, kind: 'WEB' })`. In `session`, set `session.signInId = token.signInId || null` and call `noteUse({ id, app: null })`. Add `events: { signOut: ({ token }) => endSignIn(token?.signInId) }`.
  - `noteUse` skips ids noted by this instance within 5 minutes, then `updateMany` where the id matches, `endedAt` is null and `lastUsedAt` is over 5 minutes old. It also calls `runDaily()`.
  - `bumpUserSessionVersion` → `endSignIns({ userId, keepId: keepSignInId })`; `bumpSessionVersion` → `endSignIns({})`; `signOutForGood` → `forgetSignIns`. The password route passes `keepSignInId: user.signInId`.
- [ ] **Step 4:** `npm run test:unit` passes. Commit "Website sign-ins are noted: when, and last used".

### Task 5: Receiving visits

**Files:** Create `lib/analytics/visits.js`, `app/api/visit/route.js`, `test/visits.test.mjs`. Modify `middleware.js`, `app/api/register/route.js`, `wrangler.jsonc`, `test/middleware.test.mjs`.

**Interfaces:**
- Consumes Task 2 and `runDaily`.
- Produces: `POST /api/visit` with JSON `{ page, referrer?, utm?: { source, medium, campaign, content } }`, **always 204 with no body**. `saveVisit(request, body): Promise<void>`. `saveWebJoin(request): Promise<void>`. Rate limit binding `RL_VISIT`.

- [ ] **Step 1: Failing tests:** a visit is saved with exactly `day, visitor, page, referrer, source, medium, campaign, content, country, region, city, device`, no time and no IP or User-Agent anywhere in the row's JSON. A signed-in member's row holds nothing of theirs. Not saved, still 204: `Sec-GPC: 1`; a bot; `cookie.token.role === 'ADMIN'`; `/admin`; a body over 2 KB; not JSON; rate limited; `pageVisit.create` throwing; `ANALYTICS_OFF=1`. `saveWebJoin` copies the source of that visitor's first visit of the day that has one, falls back to the first visit's referrer, saves a row with only the date when there's none, and holds no visitor code. The register route calls it for a website sign-up and not when `X-MG-Client: app`; registering still answers 201 when it fails. In `middleware.test.mjs`: with coming soon on, `POST /api/visit` passes, a cross-site one with the sign-in cookie is still 403, and `/?utm_source=instagram&utm_campaign=launch&x=1` goes to `/coming-soon?utm_source=instagram&utm_campaign=launch`.
- [ ] **Step 2:** See them fail. **Step 3:** Implement. `visit` joins `INTERNAL_STATUS_PATH` in the middleware. The redirect to `/coming-soon` keeps only `utm_source`, `utm_medium`, `utm_campaign`, `utm_content` (and `admin`, as now). Read the admin role with `getToken` (no database). Country: `getCloudflareContext().cf?.country`, else `cf-ipcountry`, else null. Region and town: `cf?.region` and `cf?.city`, trimmed to 60 characters, else null; never latitude, longitude or postcode. Save with `afterReply`. In `wrangler.jsonc`, `RL_VISIT` is 60 a minute with namespace ids `1106`, `1206` and `1306`, and each environment gets a `VISIT_SALT` KV namespace.
- [ ] **Step 4:** Creating the three KV namespaces needs Leo's OK: `npx wrangler kv namespace create mg-visit-salt-dev` (then `-uat`, `-prod`); put the ids in `wrangler.jsonc`.
- [ ] **Step 5:** Tests pass. Commit "Counting visits to the website, without cookies".

### Task 6: The browser side, and the switch

**Files:** Create `lib/visitChoice.js`, `components/VisitCounter.js`, `components/VisitSwitch.js` (+ `.module.css`), `test/visitCounter.test.mjs`. Modify `app/layout.js`, `app/privacy/page.js`.

**Interfaces — Produces:** `visitsAllowed({ storage, navigator }): boolean`, `setVisitsAllowed(storage, allowed): boolean` (whether it could be saved), key `mg-no-visits`. `visitBody({ pathname, search, referrer, first }): object`: `utm` and `referrer` only when `first`.

- [ ] **Step 1: Failing tests:** `visitsAllowed` is false with `mg-no-visits` = `'1'` and with `navigator.globalPrivacyControl === true`; **true when reading storage throws**. `visitBody` has no query string in `page`, and no `utm` or `referrer` after the first page. The rendered privacy page has a switch labelled "Don’t count my visits" in the `cookies` section.
- [ ] **Step 2:** See them fail. **Step 3:** Implement. `VisitCounter` returns null, runs on `usePathname()` changes, sends each pathname once in a row (React's double effects), and uses `fetch('/api/visit', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body })` with errors swallowed. It reads the address before `OpenInApp` tidies it. Put it in the layout beside `<OpenInApp />`, outside `<Providers>`. The switch follows the site's existing switch style. With Global Privacy Control on, it shows as on and disabled with "Your browser already asks us not to." If the choice can't be saved: "Your browser wouldn’t save this."
- [ ] **Step 4:** Tests pass. With `npm run dev`, load `/`, click to `/events`: two POSTs, both 204; switch on, reload: none. Commit "The visit counter, and a switch to turn it off".

### Task 7: The privacy policy

**Files:** Modify `lib/consentContent.js`, `app/privacy/page.js`, `app/api/v1/content/route.js`, `test/supportPolicy.test.mjs`. Create `test/analyticsPolicy.test.mjs`.

**Interfaces — Produces:** `privacyPolicyFor({ apps: boolean }): { title, updated, sections, paragraphs }` replaces the constant `privacyPolicy`. Callers pass `appCountingOn()`.

- [ ] **Step 1: Failing tests:** for both values of `apps`, no text says "we don’t use analytics", and it says "without cookies". With `apps: false`, nothing mentions "Android version" or "random number". With `apps: true`, both are there. `paragraphs` contains every section title. The app's text never says "below" about the switch.
- [ ] **Step 2:** See them fail. **Step 3:** Use this copy exactly.
  - *What we keep*, **How you sign in**, `apps: false`: "when you signed in to the website, when you last used it and when you signed out. We don’t keep which phone or computer it was. It helps us see how the club uses the site and decide what to improve (our legitimate interests)."
  - The same, `apps: true`: "whether you use the iPhone app, the Android app or the website, when you signed in, when you last used it and when you signed out. In the app we also keep your iOS or Android version and the app’s version. We don’t keep which phone or computer it was. It helps us see how the club uses them and decide what to improve (our legitimate interests). You can stop the app sending these versions in your profile."
  - **Visits to the website:** "we count visits: the page, the site or link that brought you, your country, region and nearest town (a rough guess from your internet connection), and whether you’re on a phone, tablet or computer. To count people rather than pages, we turn your internet address and browser type into a code that changes every day, and we don’t keep either of them. We don’t save your name or account with any of it (our legitimate interests). You can turn it off on the privacy page of our website. If you join on our website, we count that too, with only the day and what brought you."
  - **App updates** (`apps: true` only): "the app tells our update server which version of the app you have, with a random number for that copy of the app, so we can see that updates arrive. We keep whether it’s on an iPhone or Android, which updates it has had and which failed, when we first saw it on each version, and when we last saw it. We don’t save your name or account with any of it (our legitimate interests). You can turn it off in your profile in the app, and we then delete what we’ve kept the next time the app checks for updates."
  - *Who can see it*, added: "Only the people who run the website and app at PinstripeHQ see how you sign in and the visit numbers."
  - *Who helps us*, first sentence: "We don’t sell your information or use it for advertising, and we don’t use anyone else’s analytics or tracking tools. We keep a few simple counts of our own, described above. These services handle data for us, only to run the club, apart from Stripe’s own uses set out below:"
  - *Cookies*, two paragraphs: "The website uses only the cookies it needs to keep you signed in and secure. The one addition is the payment window on the website: it’s Stripe’s, and opening it sets Stripe’s own cookies, to take the payment and prevent fraud. We use no analytics or advertising cookies, so there’s nothing to accept." and "We count visits ourselves, without cookies. A few of your choices, such as not counting your visits, are saved on your own device."
  - *How long*, rows: "How you sign in" / "Until you delete your account, or 12 months after you last used it"; "Visits to the website" / "13 months"; `apps: true` only, "App versions and updates" / "12 months after that copy of the app was last used, or sooner if you turn it off".
  - *Your rights*, added: "Ask us if you’d rather we didn’t keep how you sign in."
  - `updated`: the date of the release, one constant for each value of `apps`.
- [ ] **Step 4:** `npm run test:unit` passes. Document the opt-out by hand in `documentation/data-model.md` (insert into `SignInOptOut`, delete that member's `SignIn` rows). Commit "Privacy policy: what we count, and how to stop it".

### Task 8: Release website counting

- [ ] **Step 1:** `vars` in `wrangler.jsonc`: `COUNT_APPS` `"0"` everywhere (nothing counts apps yet, and the policy's app parts follow it). Update `documentation/ENVIRONMENTS.md` (`ANALYTICS_OFF`, `COUNT_APPS`, `ANALYTICS_SKIP`, `VISIT_SALT`, `RL_VISIT`). Commit.
- [ ] **Before each stage's deploy** (dev, UAT, live: Steps 2, 4 and 5):
  - **Leo's OK:** create that stage's `VISIT_SALT` namespace (`npx wrangler kv namespace create mg-visit-salt-<stage>`), put its id in that stage's part of `wrangler.jsonc` and commit. Without it one visitor counts more than once.
  - In the folder it's deployed from, `npx prisma generate` first: `npm run cf:deploy:*` doesn't, and builds with the old client without a word.
  - Check that query caching is off on that stage's Hyperdrive (`npx wrangler hyperdrive get <id>`, for `mg-uat` and `mg-prod`; `mg-dev` is recorded as off). With it on, a read just after a write is out of date.
  - Live only: set `UPDATED` in `lib/consentContent.js` to the real day of the release, and commit.
- [ ] **After each stage's deploy:**
  - Workers & Pages → the Worker → Settings → Observability: invocation logs and traces are off, and a new log line has no request headers with it.
  - Cloudflare Web Analytics is off for the domain, and `/` has no `cloudflareinsights.com` script: the policy says we use nobody else's analytics.
- [ ] **Step 2, Leo's OK:** migrate then deploy **dev** (`npx prisma migrate deploy` with `DIRECT_URL`, host checked first; `npm run cf:deploy:dev`).
- [ ] **After each stage's deploy, Leo's OK:** run the `UPDATE` in `20261224130000_web_push_forget_user_agent` once more. The migration runs before the deploy, so the old code can refill a few rows in between. **Again after a rollback too**, once the new code is back: the old code fills them for as long as it runs. After a rollback, check that invocation logs are still off.
- [ ] **Step 3: Check on dev** in a browser: a visit with UTM tags makes one row with a country, region and town; signing in makes a `WEB` row; signing out ends it; the switch stops visits; `/privacy` reads right. Then run `npm run test:e2e`.
- [ ] **Step 4, Leo's OK:** the same on **UAT**. Leave it a day, and compare visit counts with Cloudflare's own request numbers for a rough match.
- [ ] **Step 5, Leo's OK, by 29 December or else after launch:** set `ANALYTICS_SKIP` on prod (the two review addresses, from the private notes, through `wrangler secret put`), back up, migrate, deploy **live**. Check one visit row, one sign-in row and the policy. **To stop counting without a deploy:** `wrangler secret put ANALYTICS_OFF --env prod` with `1`.
- [ ] **Step 6:** Remind Leo of the launch announcement line: "We’ve updated our privacy policy: we now count visits to the website, without cookies."

---

# Part 2: app counting

### Task 9: App sign-ins

**Files:** Create `lib/analytics/appAbout.js`, `test/appSignIns.test.mjs`. Modify `lib/appToken.js`, `lib/requestUser.js`, `lib/auth.js` (`getAppSession`), `app/api/v1/auth/login/route.js`, `app/api/v1/me/route.js`, `app/api/profile/password/route.js`, `test/helpers/site.mjs`.

**Interfaces:**
- Consumes `startSignIn`, `noteUse` (Task 4), `appCountingOn` (Task 2).
- Produces: request header **`X-MG-App`**: `ios 27.2; 1.0.0 (5)`, `android 16; 1.0.0 (5)`, or `off`. `appAbout(headers): { kind: SignInKind, osVersion, appVersion, off: boolean }`. App token claim `sid`. `oldTokenSignInId({ sub, iat }): string`. `tokenSignInId(claims): string | null`. `refreshedAppToken(user, nowSeconds)`, whose new token carries `user.signInId`.

- [ ] **Step 1: Check the User-Agents.** With `npx wrangler tail mg-site-dev --format json`, open the dev app on the iPhone simulator and the Android emulator and note the `user-agent` of a `/api/v1/` request from each (nothing else from the log). Use both strings in the tests. If either can't be told apart, that kind is `APP` until the app sends `X-MG-App`.
- [ ] **Step 2: Failing tests**

```js
test('what the app says about itself', () => {
  assert.deepEqual(appAbout(h({ 'x-mg-app': 'ios 27.2; 1.0.0 (5)' })), { kind: 'IPHONE_APP', osVersion: 'iOS 27.2', appVersion: '1.0.0 (5)', off: false });
  assert.deepEqual(appAbout(h({ 'x-mg-app': 'android 16; 1.0.0 (4)' })), { kind: 'ANDROID_APP', osVersion: 'Android 16', appVersion: '1.0.0 (4)', off: false });
  // An older copy of the app: the kind from its User-Agent, versions unknown.
  assert.deepEqual(appAbout(h({ 'user-agent': ANDROID_UA })), { kind: 'ANDROID_APP', osVersion: null, appVersion: null, off: false });
  assert.deepEqual(appAbout(h({ 'user-agent': IPHONE_UA })), { kind: 'IPHONE_APP', osVersion: null, appVersion: null, off: false });
  assert.equal(appAbout(h({ 'x-mg-app': 'off', 'user-agent': IPHONE_UA })).off, true);
  assert.equal(appAbout(h({ 'x-mg-app': 'ios <script>; x'.repeat(50) })).osVersion, null);
  assert.equal(appAbout(h({})).kind, 'APP');
});
test('signing in to the app makes one row, and its id travels in the token', async () => { /* one IPHONE_APP row; verifyAppToken(json.token).sid === row.id */ });
test('an old token gets a row at the next /me, once, even asked twice at once, and no new token', async () => { /* Promise.all of two GET /me → one row, its id worked out from the token; neither reply has a refreshedToken; a later /me updates the row */ });
test('a refreshed token, and one after a password change, keep the row', async () => { /* token issued 31 days ago with a sid → refreshedToken has the same sid; password route → same sid, row not ended, their other row ended */ });
test('a new iOS version updates the row; "off" clears both versions; an older app leaves them', async () => { /* 'iOS 27.1' → 'iOS 27.2' within 5 minutes of the last note; off → both null; no X-MG-App → unchanged */ });
test('counting apps switched off: no row, no new token, sign-in as before', async () => { /* COUNT_APPS unset */ });
```

- [ ] **Step 3:** See them fail, then implement. `oldTokenSignInId` is a UUID-shaped SHA-256 of `sub:iat`, so two requests agree and no token is reissued just to carry an id. Versions match `/^\d{1,3}(\.\d{1,3}){0,2}$/` and `/^\d+(\.\d+){0,2} \(\d{1,9}\)$/`; anything else is null. A changed version is saved at once: the query, not only `noteUse`'s memory, decides what's 5 minutes old or different.
- [ ] **Step 4:** `npm run test:unit` passes. Commit "App sign-ins: iPhone or Android, and their versions".

### Task 10: The app says which version it is, with a switch

**Files:** Create `mobile/src/lib/appStats.js`, `mobile/test/appStats.test.mjs`. Modify `mobile/src/lib/api.js`, `mobile/app/_layout.js`, `mobile/app/(tabs)/profile/index.js`.

**Interfaces — Produces:** `aboutHeader({ os, osVersion, version, build, off }): string`; `loadAppStats(): Promise<boolean>`, `setAppStats(on): Promise<void>`, `appStatsHeader(): string | null` (null until loaded). Stored under SecureStore key `mg.device.noStats`.

- [ ] **Step 1: Failing tests:** `aboutHeader` gives the three header forms in Task 9 exactly; `'27.2.1'` stays, Android `'16'` stays; a missing build gives `off: false` and `ios 27.2`. Nothing passed in or out names a model.
- [ ] **Step 2:** See them fail. **Step 3:** Implement. Version from `Device.osVersion` (`expo-device`), store version from `Constants.platform?.ios?.buildNumber ?? Constants.platform?.android?.versionCode` with `Constants.expoConfig.version`. **Don't add `expo-application` to `package.json`** (it could change the runtime version). `request()`, uploads and image requests send `X-MG-App` when there is one. Load the choice before the first request. `setAppStats(false)` also calls `Updates.setExtraParamAsync('stats', 'off')`, and `true` sets it to null; both are skipped when updates are off (development builds).
- [ ] **Step 4:** Profile, under "Read receipts": `NativeSwitch` "Share app statistics", with "Your iOS or Android version, the app’s version and which update it’s on, so we know what to support. Off, we don’t keep them." ("iOS" or "Android" alone would be wrong on the other: keep both.)
- [ ] **Step 5:** `cd mobile && npm test` passes. `npx expo-updates runtimeversion:resolve --platform ios` and `--platform android` give the same values as before the change (`git stash` to compare). Try the switch on the iPhone simulator. Commit "The app says its iOS or Android version, with a switch".

### Task 11: The update server notes checks

**Files:** Create `update-server/src/checks.js`, `update-server/test/checks.test.js`. Modify `update-server/src/app.js`, `server.js`, `.env.example`, `compose.yml` if needed, `docs/ota-updates.md`.

**Interfaces — Produces:** `createChecks({ targets, fetchImpl, everyMs = 30_000, most = 200, keep = 1000, log })` → `{ note(headers, pointer), flush(), stop() }`. `targets` from the environment: `ANALYTICS_URL_<CHANNEL>` and `ANALYTICS_SECRET_<CHANNEL>` (`DEVELOPMENT`, `UAT`, `PRODUCTION`); **a channel without both isn't noted.** Sends `POST <url>/api/internal/app-checks` with `Authorization: Bearer <secret>`:

```json
{ "checks": [{ "install": "<43 chars>", "platform": "ios", "runtimeVersion": "aa74…", "updateId": "uuid|null", "builtIn": false, "onLatest": true, "failed": ["uuid"] }],
  "updates": [{ "id": "uuid", "platform": "ios", "runtimeVersion": "aa74…", "publishedAt": "ISO", "message": "…" }] }
```

- [ ] **Step 1: Failing tests:** `install` is HMAC-SHA256 of `EAS-Client-ID` with the channel's secret, and the raw ID is nowhere in the body. `builtIn` when the current and embedded IDs match. `onLatest`: current equals the published update; built-in with nothing published; built-in after a rollback directive; false otherwise. `updates` holds the current published update of every pointer in the batch, once each, and no directives. Not noted: no `EAS-Client-ID`, `Expo-Extra-Params: stats="off"`, or a channel with no target. **The phone's reply is the same bytes, and as fast, when the site hangs, answers 500 or refuses.** The queue never passes 1,000. `stop()` sends what's left within 3 seconds.
- [ ] **Step 2:** See them fail. **Step 3:** Implement: `note` is called after `res.end`, inside its own try/catch; a failed batch is dropped, logged without its contents. Failed IDs are the UUIDs found in `Expo-Recent-Failed-Update-IDs`.
- [ ] **Step 4:** `cd update-server && npm test` passes. Commit "Update server: notes which update each copy of the app is on".

### Task 12: The site receives them

**Files:** Create `lib/analytics/appChecks.js`, `app/api/internal/app-checks/route.js`, `test/appChecks.test.mjs`.

**Interfaces:** Consumes Task 11's body and the secret `ANALYTICS_WRITE_SECRET` (`secretMatches` from `lib/linkPreview.js`). Produces rows in `AppInstall`, `AppInstallUpdate` and `AppUpdate`. Replies `{ ok: true }`, 401 without the secret, 503 if it isn't set, 400 for a bad body.

- [ ] **Step 1: Failing tests:** a first check makes an install and one `AppInstallUpdate`; the same again makes neither twice and moves `lastSeenAt`; a new `updateId` adds one and keeps the first date; a built-in version adds none. An existing `AppUpdate` keeps its message. Bad entries (platform `web`, an ID that isn't a UUID, over 500 checks, a message over 500 characters) are refused or cut, never saved as they are. With `COUNT_APPS` unset it answers `{ ok: true }` and saves nothing.
- [ ] **Step 2:** See them fail, implement, see them pass. Commit "The site keeps update take-up".
- [ ] **Before Step 3:** Hyperdrive's query caching is off for `mg-uat`, and for `mg-prod` before Task 13 (`npx wrangler hyperdrive get <id>`; `mg-dev` is recorded as off).
- [ ] **Step 3, Leo's OK:** `COUNT_APPS` becomes `"1"` for dev and uat in `wrangler.jsonc` (commit). Set `ANALYTICS_WRITE_SECRET` on the dev and UAT Workers and the matching values on the VPS (values made on the machine and saved in 1Password by Leo; never echoed). Deploy dev, then UAT, then the update server for those two channels only. Publish the app update to `development`, then `uat`.
- [ ] **Step 4: Check on UAT:** iPhone simulator, Android emulator and a browser signed in as a test tester give three rows of the right kinds with versions; the switch clears them, and at the app's next check for updates that copy's `AppInstall` row goes; the update appears as taken up after a second opening; deleting that account leaves no `SignIn` rows.

### Task 13: Live, with a store build

**Files:** Modify `mobile/app.config.js`, `mobile/src/lib/appStats.js`, `lib/consentContent.js`, `documentation/STORE-RECORDS.md`, `documentation/LAUNCH-TODO.md`, `wrangler.jsonc`.

- [ ] **Step 1: The solicitor's answer** (Leo): may the iOS or Android version be kept beside a name with a switch that starts on? If not, `loadAppStats()` starts off and the app asks once after sign-in; add that before going on.
- [ ] **Step 2:** Privacy file: add the Analytics purpose to User ID, and add `ProductInteraction` and `OtherDiagnosticData` (linked), and `DeviceID` (not linked), all for Analytics and none for tracking. **This changes the runtime version: only with a new store build.**
- [ ] **Step 3, Leo:** the same in App Store Connect (App Privacy) and, once Google has approved the live app, in Play Console (Data safety): Analytics on User IDs and Device or other IDs, plus App interactions and Diagnostics. Record both in `STORE-RECORDS.md`.
  Until Step 4, no production build or app update sends anything or has the switch, whatever else it's published for: `STAGES` in `mobile/src/lib/appStats.js` has only `development` and `uat`.
- [ ] **Step 4, Leo's OK:** submit the builds. **Only once both are out, in this order:**
  1. `COUNT_APPS` `"1"` for prod in `wrangler.jsonc`, `UPDATED_APPS` in `lib/consentContent.js` set to the real day of the release, and `ANALYTICS_WRITE_SECRET` on the prod Worker. Do Task 8's checks before and after a deploy again (`VISIT_SALT` has its id, `npx prisma generate` in the deploy folder, Hyperdrive caching off, invocation logs off, Cloudflare Web Analytics off, the User-Agent `UPDATE` again after a rollback). Deploy live and read `/privacy`.
  2. Add `'production'` to `STAGES` in `mobile/src/lib/appStats.js` and to its test, and publish the app update to `production`. The switch and the header start with it.
  3. Last, the `PRODUCTION` values on the VPS: from then on the update server counts phones, and each one's next check brings it the update with the switch.
- [ ] **Step 5:** Check one real row of each kind, and the policy inside the live app.

---

# Part 3: the numbers

### Task 14: Visits, joining and members

**Files:** Create `lib/analytics/sums/visits.js`, `sums/members.js`, `test/analyticsSums.test.mjs`.

**Interfaces — Produces** (pure; rows in, plain objects out):

```js
visitSums({ visits, joins, from, to }) // → { visitors, days: [{ day, visitors, pages }], sources: [{ name, visitors, joined }], campaigns: [{ campaign, source, visitors, joined }],
                                       //     pages: [{ page, views }], countries: [{ country, visitors }], towns: [{ town, region, country, visitors }], devices: [{ device, visitors }] }
joiningSums({ members })               // → { signedUp, confirmed, firstNight }
memberSums({ members, signIns, activityDays, now })
// → { active, webOnly, appOnly, both, list: [{ id, name, iphone, android, app, web, versions: ['iOS 27.2'], lastUsed: ISO }],
//     versions: [{ name: 'iOS 27', members }], trend: [{ day, webOnly, appOnly, both }] }
```

- [ ] **Step 1: Failing tests:** one visitor code on two days is 2 visitors and one visitor's five pages are 1. `days` has every day in the range, zeros included. A source is the visitor-day's first `source`, else its referrer, else "Direct or unknown"; `instagram`, `instagram.com` and `com.instagram.android` are all "Instagram". Lists are largest first, at most 20, the rest in "Other". A member with two iPhone rows shows `iphone: 2`; `list` has only members with a row in use, latest first; Android 16 and iOS 27.2/27.1 total as "Android 16" and "iOS 27"; versions not known total as "Unknown"; a member on two iPhones with iOS 27 counts once. `name` is `getDisplayName(user)`.
- [ ] **Step 2:** See them fail, implement, see them pass. Commit "The numbers: visits, joining and members".

### Task 15: Updates, nights and reach

**Files:** Create `lib/analytics/sums/updates.js`, `sums/nights.js`, `test/analyticsSumsMore.test.mjs`.

**Interfaces — Produces:**

```js
updateSums({ installs, reached, updates, now })
// → { latestPercent, needsStore: { ios, android }, list: [{ message, publishedAt, ios: { on, of, percent } | null, android: … | null, failed }] }
nightSums({ events, signups, now })
// → [{ id, title, date, places, waiting, turnedUp: number | null, noShows: number | null, firstTimers, cameBack: number | null }]
reachSums({ members }) // → { push, emailNews, members }
```

- [ ] **Step 1: Failing tests:**
  - An install has taken up an update if it reached that one **or a later one** for the same platform and runtime version. `of` is installs of that platform and runtime seen in the last 30 days; `of: 0` gives `percent: null`.
  - iPhone and Android updates with the same message published 59 minutes apart are one line, 61 minutes apart two.
  - `needsStore` is installs not on the runtime of that platform's most recently published update; 0 with none published.
  - A night with nobody ticked off has `turnedUp: null` and `noShows: null`. With 10 places and 8 ticked off, `8` and `2`. Upcoming nights have nulls. Cancelled places and test nights count nowhere.
  - First-timers had no confirmed place at an earlier night (ticked off, where that night's door list was used). `cameBack` is attendees with a place at a later past night; null for the latest night.
  - `push` counts a member with a push token and a browser subscription once.
- [ ] **Step 2:** See them fail, implement, see them pass. Commit "The numbers: updates, nights and reach".

### Task 16: The private address

**Files:** Create `lib/analytics/report.js`, `app/api/internal/analytics/route.js`, `test/analyticsReport.test.mjs`. Modify `documentation/api-reference.md`.

**Interfaces — Produces:** `GET /api/internal/analytics?days=7|30|90|365` with `Authorization: Bearer <ANALYTICS_READ_SECRET>` (not the update server's secret):

```js
{ madeAt, from, to, days, stage: 'prod' | 'uat' | 'dev', apps: boolean,
  headline: { visitors, joined, activeMembers, latestPercent },
  visits, joining, members, updates, nights, reach } // the shapes in Tasks 14 and 15
```

- [ ] **Step 1: Failing tests:** 401 without the secret and with the write secret; 503 when it isn't set; `days=5` is 400; `Cache-Control: no-store`; works while "coming soon" is on (a bearer request passes the gate). Test members, placeholders and `ANALYTICS_SKIP` are in no number or list. The reply's JSON has no email, phone, handle, photo or support field. Nothing here writes.
- [ ] **Step 2:** See them fail. **Step 3:** Implement: `findMany` with only the needed columns, then the sums. Fine for this club's size; past about 200,000 visit rows a year, move the visit totals into SQL. `days=365` goes back 365 days.
- [ ] **Step 4:** Tests pass. Commit "A private address with the club's numbers". **Leo's OK:** the secret, then deploy dev, UAT and live. Check with `curl` that no secret is 401.

---

# Part 4: the portal page (`leos-lab/PinstripeHQ`)

Clone it fresh to `/Volumes/externalMac/Dev/PinstripeHQ-site` (the Mac's `PinstripeHQ` folder is an old copy that isn't a git repo: leave it). It works on `main`. Read its `AGENTS.md` first.

### Task 17: The mock-up

- [ ] **Step 1:** Use the `dataviz` and `frontend-design` skills. One HTML page in PinstripeHQ's look (`brand-kit/colours/tokens.css`), made-up numbers and names, in light and dark, at phone and computer widths: the design's sketch, the 7 days / 30 days / 90 days / 12 months choice, the link maker, and three quieter states: nothing recorded yet, app counting not started, and the club's site not answering. It says "visitors are counted per day".
- [ ] **Step 2:** Show Leo. **Tasks 20 and 21 wait for approval of the look.** Tasks 18 and 19 don't.

### Task 18: The site on a server, looking the same

**Files:** Modify `package.json`, `next.config.ts`, `wrangler.jsonc`, `README.md`. Create `open-next.config.ts`.

- [ ] **Step 1:** Take full-page screenshots of the current build at 375, 768 and 1440 wide, and save the built `/` HTML's text, title and meta tags.
- [ ] **Step 2:** Move Next.js from 16.4.5 to at least **16.5.2** (what `@opennextjs/cloudflare` 1.21 needs), add OpenNext and `wrangler`, remove `output: "export"`, and set `wrangler.jsonc` up as the club's (`main`, `nodejs_compat`, `ASSETS`, an `env` for dev named `pinstripehq-site-dev` with no routes on the live names). `/` stays static.
- [ ] **Step 3:** `npm run build && npm run lint` pass; under `opennextjs-cloudflare preview`, `/` matches the screenshots and saved text, unknown pages give the site's own 404, and the brief builder, the project filter and ⌘K work.
- [ ] **Step 4:** Commit. **Leo's OK:** deploy the dev Worker only.

### Task 19: Only Leo gets in

**Files:** Create `src/lib/portal/access.ts`, `src/app/portal/page.tsx`, `src/app/portal/layout.tsx`, `src/lib/portal/projects.ts`, `src/lib/portal/access.test.ts`.

**Interfaces — Produces:** `readPass(jwt, { teamDomain, audience, emails, keys }): Promise<{ email: string } | null>` and `requirePortalUser(): Promise<{ email: string }>` (calls `notFound()` otherwise). Vars `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`; secret `PORTAL_EMAILS`. `PROJECTS = [{ slug: 'manchester-gents', name: 'Manchester Gents' }]`.

- [ ] **Step 1: Failing tests** with a key pair made by `jose`: a good pass gives the email; null for an expired one, another audience, another issuer, another key, `alg: none`, an email that isn't listed, no header, and **any variable unset**.
- [ ] **Step 2:** See them fail. **Step 3:** Implement on the `Cf-Access-Jwt-Assertion` header with `jose`'s `createRemoteJWKSet(https://<team>/cdn-cgi/access/certs)`. **Every portal page and data function calls `requirePortalUser()` itself**, never only the layout: the club's admin pages were once readable because only the layout checked. A test lists `src/app/portal/**/page.tsx` and fails if one doesn't. Pages are `force-dynamic` and `noindex`.
- [ ] **Step 4:** Tests pass. Commit. **Leo's OK:** create the Access application for `/portal*` on the dev Worker's hostname, allowing only Leo's email. Check: signed out goes to Access; a request straight to the Worker without a pass gets a 404.

### Task 20: The page

**Files:** Create `src/app/portal/manchester-gents/analytics/page.tsx`, `src/lib/portal/clubNumbers.ts`, `src/lib/portal/campaignLink.ts`, components under `src/components/portal/`, and tests.

**Interfaces:** Consumes Task 16's reply. Produces `getClubNumbers(days): Promise<{ ok: true, report } | { ok: false }>` (server only, 10-second limit, `cache: 'no-store'`; var `MG_ANALYTICS_URL`, secret `MG_ANALYTICS_SECRET`) and `campaignLink({ page, source, name }): string`.

- [ ] **Step 1: Failing tests:** `campaignLink({ page: '/events', source: 'instagram-story', name: 'Spring Social' })` is `https://www.manchestergents.com/events?utm_source=instagram&utm_medium=story&utm_campaign=spring-social`; the sources are Instagram bio, story and post, email and poster; an address on another site is refused. `getClubNumbers` gives `{ ok: false }` for a 401, a 500, a timeout and an unexpected body. Neither the secret nor its name is in the built browser files.
- [ ] **Step 2:** See them fail, then build the approved mock-up. The range is `?days=` and defaults to 30. With `apps: false`, the app parts say "Starts with the next store version". Every chart has its numbers as text too.
- [ ] **Step 3:** Tests and lint pass. Check it against dev's real numbers at phone and computer widths, light and dark. Commit. **Leo's OK:** deploy the dev Worker and show Leo.

### Task 21: Live, and written down

- [ ] **Step 1, Leo's OK:** create the live Access application for `pinstripehq.com/portal*` **and** `www.pinstripehq.com/portal*` first, set the live vars and secrets, then deploy. Keep the previous version's id for `npx wrangler rollback`.
- [ ] **Step 2: Check:** the public page matches Task 18's screenshots; `/portal` asks for sign-in on both names; Leo sees live numbers.
- [ ] **Step 3:** Update the knowledge base (`projects/manchester-gents-site.md`, `projects/pinstripehq.md`, `plans/pinstripehq-customer-portal.md`: the site is no longer static, the first portal page exists, Access for Leo), this repo's `documentation/architecture.md` and `docs/ota-updates.md`, and tick the plan.

## Not in this plan

"Online now", customer sign-in, showing any of this to club admins, and moving `mg-uptime` into the portal.
