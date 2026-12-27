# API Reference (Next.js Route Handlers)

All endpoints live under `app/api`. Requests/Responses use JSON. Errors return `{ error: string }` with appropriate status codes.

## Auth

### `POST /api/register`
- **Purpose:** Create a new user with consent metadata.
- **Payload:** Matches `registerSchema`.
- **Responses:**
  - `201` `{ user: { id, email, instagramHandle } }`
  - `409` if email or handle already exists.
  - `400 { error, field }` if validation fails: the first problem in plain words and the field it's about (`lib/registerErrors.js`; was a 500 until 2026-12-21).
  - `500` generic failure.
- **Notes:** Password stored hashed; sets all consent booleans, timestamps.

### `POST /api/auth/[...nextauth]`
- NextAuth credentials endpoint (handled automatically).
- Accepts `identifier` and `password` in body (NextAuth request).
- Returns session/JWT cookies on success.

### `POST /api/auth/forgot-password`
- **Purpose:** Issue a password reset link for a member account.
- **Payload:** `{ identifier: string }` (email or Instagram handle) validated with `passwordResetRequestSchema`.
- **Responses:** Always returns `200 { success: true }` when the payload is valid; `400` on validation error; `500` on unexpected failure.
- **Notes:** Does not disclose whether the account exists; skips placeholder users; emails the reset link when SMTP is configured.

### `GET /api/auth/reset-password`
- **Purpose:** Lightweight validity check for a reset token.
- **Query:** `token` (string).
- **Response:** `200 { valid: boolean }` (or `400` when the token is missing).

### `POST /api/auth/reset-password`
- **Purpose:** Finalise a password reset using a valid token.
- **Payload:** `{ token, password }` validated with `passwordResetSchema`.
- **Behaviour:** Verifies that the token is unused/unexpired, updates the user password hash, marks the token as used, clears other tokens, and bumps the session version (signs out existing sessions and removes the member's push tokens).
- **Responses:** `200 { success: true }`, `400` when the token is invalid/expired, `500` on server error.

## Visits

### `POST /api/visit`
- **Purpose:** Count a page view of the website, without cookies (`lib/analytics/visits.js`).
- **Auth:** None. Rate limited with `RL_VISIT`, 60/min per IP. Open while the site is "coming soon" or outside the beta; the cross-site check still applies.
- **Payload:** `{ page, referrer?, utm?: { source, medium, campaign, content } }`, JSON, at most 2 KB.
- **Response:** Always `204` with no body, whether or not anything was saved. Not counted: maintenance mode, an `Origin` other than our own host, `Sec-GPC: 1`, bots, signed-in admins, admin pages.

## Report reminders

### `POST /api/internal/report-reminders`
- **Purpose:** Remind admins (priority notification) and the club (email) about reports still open 12, 6, 2 and 1 hours before their 24 hours are up (`lib/reportReminders.js`). The chat server asks every 5 minutes.
- **Auth:** `Authorization: Bearer <LINK_PREVIEW_SECRET>`. Open while the site is "coming soon", as other bearer calls are.
- **Payload:** None used.
- **Behaviour:** Each reminder goes once, however many checks run at a time. Everything due shares one reminder, and a thing several members reported counts once, from the first report. After an outage only the latest one goes. Reports from test members or about test nights have none.
- **Also:** each check finishes hiding any reported picture the photo service couldn't be told about earlier (`finishHeldPictures`, `lib/heldPictures.js`), and stops any support payment still set to renew for someone who's blocked (`holdWhatRenews`, `lib/support/hold.js`).
- **Responses:** `200 { ok: true, reminded }` (how many reported things), `401` wrong secret, `503` secret not set or maintenance, `500` on failure.

## App checks

### `POST /api/internal/app-checks`
- **Purpose:** The update server says which update each copy of the app is on (`lib/analytics/appChecks.js`), for take-up. Nothing is linked to a member.
- **Auth:** `Authorization: Bearer <ANALYTICS_WRITE_SECRET>`. Open while the site is "coming soon", as other bearer calls are.
- **Payload:** `{ checks: [{ install, platform, runtimeVersion, updateId, builtIn, onLatest, failed }], updates: [{ id, platform, runtimeVersion, publishedAt, message }], off: [install] }`, JSON, at most 512 KB, 500 of each. `install` is a one-way code (43 base64url characters). `off` can be left out: the copies whose member has switched statistics off.
- **Behaviour:** A bad entry is left out on its own; a message is cut at 500 characters and `failed` at 10 ids. How many entries were left out is logged. `publishedAt` must be 2020 or later. At most 50 different states are brought up to date from one body, the most shared first; the other copies wait for their next check. An update already known keeps its first message; the date a copy was first seen on an update never moves, and the date it was first seen on its runtime version starts again when that changes. The copies in `off` are deleted with all they've run, even while counting is off.
- **Responses:** `200 { ok: true }` (also, saving nothing, unless `COUNT_APPS` is `1`), `400` wrong shape or too long, `401` wrong secret, `503` secret not set or maintenance, `500` not saved.

## Refused sign-ins

### `GET /api/internal/security`
- **Purpose:** How many sign-ins and floods were turned away in the last two hours, and who the admins are (`lib/securityCounts.js`). It holds admins' names, so treat a reply as private.
- **Auth:** `Authorization: Bearer <SECURITY_READ_SECRET>`.
- **Response:** `200 { madeAt, stage, counting, windows: [{ at, kind, count }], admins: [{ ref, name, changes }] }`, `no-store`; `401` wrong secret; `503` secret or table not set up, maintenance, or no database.

## The club's numbers

### `GET /api/internal/analytics`
- **Purpose:** Visits, joining, members, app updates, nights and reach as one report (`lib/analytics/report.js`), for the portal's page on pinstripehq.com. **It holds members' names**, so treat a reply as private: don't save, log or paste one.
- **Auth:** `Authorization: Bearer <ANALYTICS_READ_SECRET>`, a different value from the update server's. Open while the site is "coming soon", as other bearer calls are.
- **Query:** `days`, required: `7`, `30`, `90` or `365`. UK days, today included.
- **Response:** `200 { madeAt, from, to, days, stage, counting, apps, headline, visits, joining, members, updates, nights, reach }`, `no-store`.
  - `stage` is `prod`, `uat` or `dev`, from the address asked. `counting`: visits and sign-ins are being counted. `apps`: the apps' part is too.
  - `headline`: `{ visitors, joined, activeMembers, latestPercent }`, the same numbers as further down. `latestPercent` is null when no phone could have an update.
  - The other parts are described where they're worked out, in `lib/analytics/sums/`. Active members and app updates are always about the last 30 days, and reach about now, whatever `days` is.
  - `visits.before`: `{ visitors }` in the same number of days just before `from`, or null when that can't be compared: counting began during those days, some are older than visits are kept (always so for 365 days), a day in either reached 20,000 visits, or they couldn't be counted.
  - `visits.cutDays`: days that reached 20,000 visits, the most a day keeps, so their numbers are too low. Normally `[]`.
  - `joining.inApp`: sign-ups the website didn't count as its own, from the day counting began (the first visit there is). Null when there has never been one.
  - `updates.cut`: true when over 5,000 installs were seen in the last 30 days, or they've run over 50,000 updates between them; only the most recent are counted. Normally false.
  - `nights`: those in the period, any in progress, and the next one, newest first. `slug` is the night's address: `/events/<slug>`.
- **Who's in it:** Not test members, placeholders or `ANALYTICS_SKIP`, except that a night's places and turn-out include its guests without an account. A website "joined" holds no member, so it can be a test member's.
- **Names** are the site's own (`getDisplayName`), but never a handle: "No name" instead. No email, phone number, handle, photo or support details.
- **Responses:** `400` any other `days`, `401` wrong secret, `503` secret not set, maintenance, no database, or the analytics tables not there yet, `500` anything else. Errors are `{ error }`. Over 300,000 visits in the period is a `503` too, with `code: 'TOO_MANY_VISITS'`: ask for fewer days.
- Only reads. Nothing is saved or cached.

## Profile

### `PATCH /api/profile`
- **Auth:** Requires logged-in member.
- **Payload:** Matches `profileUpdateSchema`.
- **Behaviour:** Updates user record consents and `termsAgreed`. Saving never agrees to a new version of the community guidelines, and the first date they agreed stays.
- **Responses:**
  - `200` `{ success: true }`
  - `400` validation error.
  - `401` unauthenticated.
  - `500` server error.
- **Note:** Also updates first/last/preferred names, phone number, and private profile photo URL.

### `POST /api/profile/password`
- **Auth:** Signed-in member: website session or app bearer token (`/api/v1` wrapper, `lib/requestUser.js`). Rate limited with `RL_LOGIN` per IP and member.
- **Payload:** `{ currentPassword, newPassword }` (new password at least 6 characters, as sign-up and reset).
- **Behaviour:** Checks the current password, saves the new hash, clears outstanding reset links and bumps the member's session version, so every other website and app sign-in (and chat connection) ends. The caller stays signed in:
  - website: the reply carries `sessionProof` (signed with `NEXTAUTH_SECRET`, valid 5 minutes). The profile page passes it to NextAuth's `update({ sessionProof })`; the `jwt` callback in `lib/auth.js` moves that browser's token to the new version (`lib/sessionVersion.js`). If that fails the page signs out and asks the member to sign in again.
  - app: the reply carries a fresh `token`.
- **Responses:** `200 { changed: true, sessionProof | token }`, `400` validation (too short, same as current), `401` not signed in, `403` wrong current password, `429` rate limited.

### `POST /api/profile/photo`
- **Auth:** Optional (used by registration and profile flows).
- **Payload:** `multipart/form-data` with fields:
  - `file` – JPEG, PNG, WebP, AVIF or HEIC, up to 10 MB.
  - `variant` – either `original` (default) or `cropped`.
- **Behaviour:** Uploads to Pinstripe as a `private` member photo (kept in Pinstripe's private storage, never at a public address). Signed-in members upload under their own id; sign-up uploads are held under `registration` and moved to the new member when the account is created. `original` is the full-resolution suited reference; `cropped` is the 400×400 circular PNG.
- **Responses:**
  - `201` `{ url: "pinstripe:<photoId>", previewUrl, variant }`; save `url` on the profile, use `previewUrl` (valid 30 minutes) to show it straight away.
  - `400` when file missing/invalid.
  - `500` on storage failure.

### `POST /api/profile/photo/preview`
- **Auth:** Optional, as above. Its own five a minute per IP.
- **Payload:** `multipart/form-data` with `file`, as above.
- **Behaviour:** Answers with the photo as a JPEG (at most 1600 px), for the cropper when the browser can't draw the file (HEIC outside Safari). Nothing is stored.
- **Responses:** `200` `image/jpeg`, `400` not a photo we take or it can't be read, `403` email not confirmed, `429`, `502`.

## Events

### `GET /api/events`
- Returns published events ordered by `startTime`.
- Response: `{ events: Event[] }` (raw Prisma output).

### `POST /api/events`
- **Auth:** Admin only (`requireAuth('ADMIN')`).
- **Payload:** `eventSchema`.
- **Response:** `201 { event }`.

### `PUT /api/events/{eventId}`
- **Auth:** Admin only.
- **Payload:** Partial event object (validated with `eventSchema.partial()`).
- **Response:** `200 { event }`.

### `DELETE /api/events/{eventId}`
- **Auth:** Admin only.
- **Response:** `200 { success: true }`.

### `DELETE /api/admin/events/{eventId}/attendees/{userId}`
- **Auth:** Admin only.
- **Behaviour:** Removes a specific attendee from an event (used by the event admin workspace).
- **Responses:**
  - `200 { success: true }`.
  - `404 { error }` if the RSVP does not exist.
  - `400` when ids are missing.
  - `500` on unexpected failure.

### `PATCH /api/admin/events/{eventId}/attendees/{userId}`
- **Auth:** Admin only.
- **Payload:** `{ status: 'CONFIRMED' | 'WAITLISTED' | 'CANCELLED' }` (going, waiting list, gave his place back).
- **Behaviour:** Moving someone to going pushes "You're going to …" to him. Leaving going clears his door tick.
- **Responses:** `200 { ok, status }`, `400`, `404` when he isn't on the list.

### `POST /api/v1/admin/events/{eventId}/door` (the door list, 2026-12-01)
- **Auth:** Admin only (app bearer token or website session).
- **Payload:** `{ userId: string, arrived: boolean }`.
- **Response:** `200 { userId, checkedInAt: ISO string | null }`. Ticking twice keeps the first time; `arrived: false` clears it. Stored on `EventSignup.checkedInAt` / `checkedInById`.
- **Errors:** `400` bad body, `403` not an admin, `404` not on the guest list (or no such event), `409` he's on the waiting list or gave his place back (move him to going first).
- `GET /api/v1/admin/events/{eventId}` includes `checkedInAt` (ISO or null) on every attendee.
- **2026-12-02:** the admin member shape (`member` on each attendee of `GET /api/v1/admin/events/{eventId}`, and in `/api/v1/admin/members`, `/api/v1/admin/members/{userId}` and `/api/v1/admin/overview`) has `isTest: boolean`, true for the automated test accounts (`User.isTest`, the e2e members). The user summaries in `POST /api/admin/events/{eventId}/attendees` `stats` carry it too. Admin APIs only: member-facing APIs never return it.
- **2026-12-23:** the website and app only offer the door list from 7 days before a night starts until 7 days after it ends (`lib/doorWindow.js`, `mobile/src/lib/door.js`). This endpoint itself doesn't check the date.

### `PATCH /api/v1/admin/members/{userId}` (make or remove an admin, 2026-12-01)
- **Auth:** Admin only.
- **Payload:** `{ role?: 'ADMIN' | 'MEMBER', appAccess?: boolean }` (at least one).
- **Response:** `200 { member }` (the admin member shape, `isAdmin`, plus `betaApprovedAt`).
- **Errors:** `400` bad body, `403` not an admin, `404` no such member, `409` removing your own admin role, demoting the last admin, or making a placeholder an admin.
- The website session reads the role from the database on every request, so a change applies at once.

### `GET /api/v1/admin/cover-options?eventId=&location=&before=`
- Admin only. A night's own gallery and promo gallery slugs, and earlier nights at the same venue (`normaliseLocation`) with their galleries and covers, for the cover picker. Each gallery comes with its pass (`galleryPass`, `assetsPass`; see "Gallery passes" in `app-api.md`).

### `GET /api/v1/admin/events/{eventId}/gallery-pass?assets=1`
- Admin only. A new pass for a night's gallery, or with `assets=1` its promo gallery: `200 { gallery: { eventSlug, pass } }`. `404` when there's no such night.

### Beta testers (2026-12-23, dev and UAT only: 404 on the live site)
- For people in the test: `POST /api/v1/tester/progress { task, done }`, `POST /api/v1/tester/feedback` (form data: `body`, `task?`, `kind?` STOPPED, ANNOYING or IDEA, `device?`, `screenshot?`), `POST /api/v1/tester/google-account { email }`. `403` for anyone else.
- Admin only: `POST /api/v1/admin/testers { userIds?, address?, email? }` gives access and sends the invitation (up to five members at a time), `PATCH /api/v1/admin/testers/{id} { googleAdded: true }` emails the Android link, `DELETE /api/v1/admin/testers/{id}` takes back an invitation nobody has used, `PATCH /api/v1/admin/tester-feedback/{id} { status }`, `GET /api/v1/admin/tester-feedback/{id}/image`.

### Other admin additions (2026-12-01)
- `PATCH /api/events/{eventId}/cover`: `coverFocus` may carry `mobile: { x, y }` for tall (phone) crops.
- `POST /api/admin/members/{userId}/chat-ban` bans from chat (DELETE lifts it). `DELETE /api/admin/members/{userId}/under-18` unblocks someone who said they're under 18 (see "Under 18" in `app-api.md`). `DELETE /api/admin/members/{userId}` refuses your own account.
- `POST /api/admin/rsvp-reminders/send` takes `kind: 'going'` to remind someone already going.
- `POST /api/v1/admin/announcements` takes `email: true` to also email audience members without the app (50 per request, one at a time, the rest after the reply; `EMAIL_REDIRECT_TO` applies). Reply adds `email: { sent, failed, queued }`.
- `POST /api/v1/admin/announcements` (2026-12-21): the Announcement record and the chat post are written first, then the push goes out. A push or email failure after that still replies `200` with `note` ("Posted, but the phone notifications didn't go out."), so a retry never pushes everyone twice.
- `GET /api/v1/admin/settings` → `comingSoon: { enabled, disableAt, active }` (2026-12-21): `active` = enabled and `disableAt` not yet reached, the same rule as `POST /api/admin/coming-soon` and the middleware. `POST /api/admin/coming-soon { enabled, disableAt }`: `disableAt: null` or `''` clears the switch-off time; leaving `disableAt` out keeps it.
- `POST /api/admin/events/{eventId}/attendees` (2026-12-21): gents already on the list as `CANCELLED` or `WAITLISTED` are moved to going (as `PATCH …/attendees/{userId}`: no capacity limit for admins, and he gets the "You're going" push) and come back in `created` (and `movedToGoing`); only gents already going are `skipped`. The placeholder-table path counts them in `stats.added`.
- `POST /api/admin/placeholders`: a bad row is `400 { error }` ("Line 2: Instagram handles can only use letters, numbers, full stops and underscores."), not a 500. `PATCH /api/admin/members/{userId}`: an email another member uses is `409 { error: 'Another member already uses that email.' }`; no such member `404`.
- New-report pushes to admins (`POST /api/v1/reports`) open `/admin/reports` (the app's screen; the website's notifications page maps it to `/admin/chat-reports`).
- `GET /api/v1/chat/messages/{messageId}/image`: readable by the same people as the chat server's `getAccess` (`lib/chatAccess.js`): DMs and group chats only their members (site admins included), the community chat every member but placeholders, event chats site admins and members going when the night's chat is on. Group photos no longer 500.
- Dismissing a chat report dismisses every open report on that message.

### Chat, app and push APIs
See `documentation/app-api.md` (the Instagram attendee sync route was removed when chats moved in-app).

### App API additions for the website/app gaps (2026-12-01)
Full shapes in `documentation/app-api.md`. All need a signed-in member (app token or website session).
- `GET /api/v1/members?filter=everyone|new|met|going&q=&cursor=&limit=` – the members wall, paginated (60, max 100), public fields plus `met`, `nightsTogether`, `nightsCount`, `joined`, `newThisWeek`, `note`. `Cache-Control: private, no-cache` (was `max-age=60` until 2026-12-21).
- `GET /api/v1/members/{userId}` – adds `nightsTogether` (cards, both going then both been), `nightsTogetherCount`, `bothGoingCount`.
- `GET /api/v1/me/evenings` – `{ gentsMet, gentsMetCount, nightsAttended, nightsAttendedCount }`. `Cache-Control: private, no-cache` (was `max-age=60` until 2026-12-21).
- Event cards (`GET /api/v1/events`, `GET /api/v1/events/{eventId}`) add `createdAt`; past nights add `photoCount` (latest 12 in the list, 2.5 s limit, cached 5 minutes).
- Shared code: `lib/memberWall.js` (wall note, filters, order; also used by `/members`), `lib/memberNights.js` (`gentsMetCounts` is now one query, `pastNightsCount` for `_count` selects), `lib/eventFields.js` (`toEventCard`), `lib/nightPhotos.js` (photo counts with a time limit), `lib/apiV1.js` (`v1(handler, { cacheSeconds })`).

## Event Signup

### `POST /api/events/{eventId}/signup`
- **Auth:** Logged-in members only.
- **Payload:** `{ specialRequests?: string }` (optional).
- **Guards:**
  - Checks deadline, capacity, duplicate RSVPs.
  - They've agreed to the community guidelines as they are now (`agreedToGuidelines`).
- **Responses:**
  - `201 { signup }` on success.
  - `400` with message when terms not accepted or deadline/capacity violated.
  - `401` unauthenticated.
  - `404` event missing.
  - `500` server error.

### `DELETE /api/events/{eventId}/signup`
- **Auth:** Logged-in members.
- **Behaviour:** Removes matching RSVP via `deleteMany`.
- **Responses:**
  - `200 { success: true }`.
  - `404` if no RSVP existed.
  - `401` unauthenticated.

## Auth Utilities

### `lib/auth.js`
- Exports `authOptions` for NextAuth.
- `requireAuth(role?)` helper returns session or JSON error response.

## Admin Members

### `PATCH /api/admin/members/{userId}`
- **Auth:** Admin only.
- **Payload:** Partial member update (names, contact info, placeholder flag, photo consents).
- **Responses:** `200 { member }`, `400` validation error, `500` server error.

### `DELETE /api/admin/members/{userId}`
- **Auth:** Admin only.
- **Behaviour:** Permanently removes the member record (and cascading RSVPs).
- **Response:** `200 { success: true }` or `500` when the delete fails.

## Error Handling Conventions
- All handlers return JSON responses.
- Validation errors from Zod result in `400` with first issue message when trapped manually.
- Prisma errors logged to server; 500 returned with generic message.

## Adding New Endpoints
1. Create handler under `app/api/{namespace}` in App Router syntax (`route.js`).
2. Use `getServerSession(authOptions)` when auth needed.
3. Validate body with Zod schema in `lib/validators.js`.
4. Update this document with route description.
5. If schema changes, update `documentation/data-model.md`, `auth-and-consent.md`, and any relevant UI docs.***
