# App API (v1) and chat protocol

Used by the Manchester Gents iOS/Android app, the website's chat, and later
suited.social (via account linking). Keep `/api/v1` backwards compatible; add
`/api/v2` for breaking changes.

## Auth
- Every `/api/v1` reply carries `Vary: Authorization, Cookie` and is never
  kept by the phone: `no-store`, or `private, no-cache` for the routes that
  used `cacheSeconds` (2026-12-21).
- `POST /api/v1/auth/login` `{ identifier, password }` → `{ token, user, chatUrl }`.
  Same credentials as the website (email or Instagram handle). The token is an
  HS256 JWT (`lib/appToken.js`) signed with `APP_TOKEN_SECRET` (falls back to
  `CHAT_TOKEN_SECRET` until that's set; only the Worker should hold it), valid
  60 days, and dies when an admin bumps the session version ("log everyone out").
  Wrong email, handle or password all give the same 401 (2026-12-01). Rate
  limits: 10/min per IP and account, 40/min per IP.
- Send it as `Authorization: Bearer <token>`. Website routes still accept the
  NextAuth cookie (`lib/requestUser.js`).
- Renewal (2026-12-21): once the token in use is over 30 days old,
  `GET /api/v1/me` adds `refreshedToken` (a new 60-day app token for the same
  member and session version). Store it in place of the old one. Not sent to
  the website (cookie sessions) or for younger tokens.
- Noted sign-ins (2026-12-24, only where `COUNT_APPS` is `1`): the token may carry
  `sid`, the id of its `SignIn` row (iPhone or Android, when, last used). It's only
  for counting: no check looks at it. For a token without one the id is worked out
  from its `sub` and `iat`, and `GET /api/v1/me` makes the row after its reply. No
  token is ever sent just to add an id; a renewed one carries it.
- `X-MG-App` (optional): `ios 27.2; 1.0.0 (5)`, `android 16; 1.0.0 (5)`, or `off` if
  the member doesn't share versions, which clears the saved ones. Without it the
  kind comes from the User-Agent, which isn't kept.
- While the website shows coming soon (2026-12-21), the app keeps working for
  everyone: `/api/v1/*`, `/api/register` and any `/api/*` request with
  `Authorization: Bearer …` or `X-MG-Client: app` skip the gate (middleware.js
  `isAppApiRequest`). Other `/api/*` callers get `503 { error, comingSoon: true }`
  (admins with a website session still get through). `/api/*` is answered on
  both `manchestergents.com` and `www` (no 308 to www for API calls).
- `GET /api/v1/chat/token` → `{ token, chatUrl }`: a 1-hour chat token. The app and
  the website's chat page open the WebSocket with this, never with the sign-in
  token; the chat server only accepts `kind: 'chat'` (2026-12-01).
- Sign-up (`POST /api/register`) requires `ageConfirmed: true` ("I'm 18 or over",
  saved as `ageConfirmedAt`) and takes `emailNews?: boolean` (off unless sent). New passwords: 8+.
  Validation problems: `400 { error, field }`, the first problem in plain words
  and the field it's about (`lib/registerErrors.js`, 2026-12-21).
- Email check (2026-12-22): a new member has to open the link we email them.
  `emailVerified` is in the login reply's `user` and in `GET /api/v1/me`; if
  it's missing (an older server), treat the member as confirmed. Until then
  RSVPs, chat tokens, members and profiles, photo uploads, chat pictures,
  "Your evenings", galleries and registering for push answer
  `403 { error, code: 'email_unverified' }`. `error` is words to show as they
  are (older app builds do), `code` is what to check. Signing in, `/api/v1/me`,
  the routes below and deleting the account keep working.
  - `GET /api/v1/events/:id` still answers, with `attendees: []` and `canChat: false`.
  - `POST /api/email/resend` → `{ sent: true, email, emailVerified: false }`, or
    `{ emailVerified: true }` if there's nothing to confirm. One a minute:
    `429 { error, code: 'just_sent', retryAfter }`. `429` too after ten confirmation emails in an
    hour, counted with those from changing address. `502` if the email
    couldn't be sent.
  - `POST /api/email/change` `{ email, password }` → `{ email, emailVerified: false, sent }`.
    The new address has to be confirmed. `sent: false`: it's changed, but the
    email couldn't be sent (offer "Send it again"). `403` wrong password,
    `409` in use, `429` after ten confirmation emails in an hour. The member's
    open chat connections close.
  - `GET /api/v1/me` and the login reply's `user` have two more until they
    confirm. `emailLinkSent`: false if no link has gone to their address, so
    "Check your email" sends one as it opens. Missing (an older server): treat
    as sent. `existingMember`: they've been in before, so it says they're still
    a member.
  - Members from before the check confirm too, from launch day
    (`scripts/ask-to-confirm-email.mjs`, live only).
  - Chat server: the WebSocket `auth` answers
    `{ type: 'error', code: 'email_unverified' }`, and no chat push goes to
    their phones or browsers. A connection closed after a change of address is
    an ordinary close: reconnecting asks for a chat token, and its 403 is the
    sign to show "Check your email".
  - `POST /api/email/verify` `{ token }` (no sign-in; the website's
    `/verify-email` page calls it) → `{ emailVerified: true, status }`, or
    `400 { error, code: 'invalid' | 'expired' }`. Links last 48 hours and work once.
    The app calls it too, without its token: the emailed link opens the app when
    it's on the phone (`lib/appLinks.js`, `mobile/app/verify-email.js`). It
    confirms the address and never signs anyone in.

## Me
- **The "what's new" story**, once per member on the website or in the app:
  `me.whatsNewSeenAt` is null until then (missing on an older server: no story).
  `me.newMember` is true for someone who joined on this site, who gets a welcome
  instead. `GET /api/v1/me/whats-new` → `{ firstName, initial, night, met, photos }`
  is what its pictures show, and never says anything about supporting the club.
  `PATCH /api/v1/me { whatsNewSeen: true }` ends it.
- **18 or over.** `me.ageConfirmed` is false for a member from the old site who hasn't
  said so yet (missing on an older server: don't ask). The website and the app ask
  before the story, or on its own if they've seen that, and
  `PATCH /api/v1/me { ageConfirmed: true }` keeps the date: the server's, once, never
  changed. `me.newMember` goes by when they said it (as they signed up, or later), so
  answering never turns a member from the old site into a new one.
- **Community guidelines.** `me.termsAgreed` is whether they've agreed to them as
  they are now, `me.termsSignedAt` the first time they ever agreed (it never moves), and
  `me.guidelinesAgreedAt` when they agreed to the latest version. `me.guidelinesDue` is
  true until they have: the app then asks over every screen but the few that stay open
  (missing on an older server: don't). `GET /api/v1/content` has the short version they
  agree on (`guidelinesShort`: `intro`, `points`, `note`) and the full text
  (`guidelinesSections`, the same blocks as the privacy policy); both are missing on an
  older server. "I agree", after the short version, is
  `PATCH /api/v1/me { acceptTerms: true }`. Older app builds may still send
  `{ guidelinesLater: true }` for their "Not now": it's accepted and ignored. Booking a
  night needs `termsAgreed`, so they ask there and on the profile too.
- **Under 18.** `PATCH /api/v1/me { under18: true }` (asked once if they're sure) keeps
  `under18At` and signs them out everywhere, chats included. From then on
  `POST /api/v1/auth/login` answers `403 { error, code: 'adults_only' }` to the right
  password: show a screen that says so (the website's is `/adults-only`); `error` is
  words to show as they are, as older app builds do. While an admin checks
  (`lib/under18.js`), nothing is deleted: other members don't see them anywhere, nobody
  can message them, their places are held and still count, the club's emails stop and a
  support payment won't renew. Admins get one priority notification, with no name.
  - `GET /api/v1/admin/members/{userId}` has `member.under18`: null, or the box for the top
    of their page, in words: `{ at, title, lead, points, mistake, remove, unblock: { label,
    title, body } }`. Each of its `events` has `held` (its `status` stays `CONFIRMED`).
    `member.blocked` is on every admin member shape.
  - `GET /api/v1/admin/events/{eventId}` gives a held place the status `HELD`: show it on
    the guest list, never on the door list.
  - Adding them to a night, moving them to going, ticking them off and reminding them are
    `409 { error }`.
  - `DELETE /api/admin/members/{userId}/under-18` unblocks them → `{ ok, notice? }`:
    `notice` is words for the admin. They're asked again when they sign in, and a held
    place at a night that's over or full by then goes to its waiting list.
- `GET /api/v1/me` → `{ me, refreshedToken? }`: own profile, incl. `eventsAttended` (`refreshedToken`: see Auth).
- `GET /api/v1/me` also returns `emailNews` (emails about nights and club news,
  off until they say yes; the "what's new" story asks);
  `PATCH /api/v1/me { emailNews }` turns them on or off. Emails carry a signed
  one-click unsubscribe link (`/api/email/unsubscribe?t=…`, GET or POST; a POST
  with the app's header gets JSON).
- Links to our own site in emails open the app when it's on the phone: they're
  written as `/go/…` (`lib/emailLinks.js`), which the app claims
  (`lib/appLinks.js`, `mobile/src/lib/emailLinks.js`) and `middleware.js` sends
  on to the page otherwise. `/verify-email?token=…` is claimed as it is. A reset
  link uses `GET /api/auth/reset-password?token=…` → `{ valid }` and `POST
  { token, password }` → `{ success, identifier }`, then signs in.
- **When a mail app opens a browser instead** (seen with Spark on an
  iPhone, which opened Chrome), phones see an "Open the app" bar on the home page, What's on and a
  night (`components/OpenInApp.js`). It uses the app's own scheme. Password
  resets don't get one, so their one-time code never goes through a scheme.
- `POST /api/v1/reports` `{ kind: 'member'|'photo'|'room', targetId, eventId?, picture?, reason? }`
  → `{ reported: true, hidden }`; 409 if this member already reported it, 403 `email_unverified`
  before they've confirmed their email. `hidden` is true when the picture it's about is hidden now
  (below). `picture` is the address of the profile photo or group picture on screen: if it has been
  changed since, the new one is left alone. Pushes and emails the team, except about a test night
  (a photo's by the gallery it's in, a chat's by its own night) or from a test member (`User.isTest`).
  `reason` is the choice, then `: ` and the member's note. The alerts, their saved copies and the
  emails say what was reported and the choice (`alertWords`, `pickedReason`, `lib/reportReasons.js`;
  the chat server has a copy), then "They added a note." A reason that isn't on the list isn't
  shown. The note is only on the reports page.
  (Chat messages are reported through the chat server's `report`. Reported again by the same
  member after it was closed, a message's report opens again with a new 24 hours, unless the
  message was removed.) Admins see them in
  `GET /api/v1/admin/reports` → `contentReports`, and act with
  `POST /api/v1/admin/content-reports/:id { action }`: `resolve`, `dismiss`, `remove` when there's a
  `picture`, `lock` when `canLock`. Every open report about the same picture closes together. A
  member has one report per member, photo or group (`reporterId`), and another (`againById`) for
  each further picture, or if it isn't about a picture.
- **Reported chat photos** (`HeldPhoto`, `lib/heldPhotos.js`). A report hides the photo from
  everyone at once: its messages get a `deletedAt`, and it can't be sent again (`photo_held`).
  `POST /api/admin/chat-reports/:id { action }`: `dismiss` puts it back, `remove` and
  `remove_and_ban` leave it out, `lock` is for when someone in it may be under 18.
  `GET /api/admin/chat-reports/:id/photo` shows it to an admin who chose to look (noted).
  Reported with the reason "Someone may be under 18" it's **locked**: nobody can open it, the
  sender can't post, it outlasts both accounts, and it's in `GET /api/v1/admin/reports` →
  `locked`. `POST /api/admin/held-photos/:id { action: 'reported', reference }` records that
  it's been reported to the authorities; it stays locked. Until then a photo that was locked by
  mistake can be put back (below). In `items`, `message.canLook` is false once it's been locked,
  and `message.canPutBack` is false with a `message.why` when `dismiss` would be refused (409).
  `dismiss` closes the reports that were open when the admin chose it; one that comes in at the
  same moment stays open.
  Run the `held_photos` migration before deploying the chat server or the website.
- **Gallery photos, profile photos and group pictures are held the same way**
  (`lib/heldPictures.js`, `HeldPhoto.kind`). A gallery photo is hidden whatever the reason, the
  other two when the reason is about the picture (`ABOUT_THE_PICTURE`, `lib/reportReasons.js`). It
  leaves every page, cover, share card, chat and list at once. In `contentReports`, `picture` is
  then `{ hidden, ready, canPutBack, canLook, why }`, and nothing else there leads to it. `why` is
  only there if it can't be put back because of what a report says.
  - `dismiss` puts it back: added again from the private copy, so it has a new id and address, and
    a gallery photo is first in its gallery. Covers, featured photos, the home page and link cards
    show it again where nothing else has been chosen since (`wasAt`), and so does a member's
    profile or a chat, unless there's a new picture. `pastRefs` has its earlier ids.
    A hidden profile photo or group picture isn't shown again if they've set or removed one since
    (`replacedAt`).
  - `remove` (or `resolve`) leaves it hidden for good (`removedAt`). Once put back, it stays when it's
    reported again, until an admin chooses `remove`, or someone says a person in it may be under 18.
    (Not if it was put back as a lock had been a mistake: see below.)
  - The row says what should be true, and it's written first. `finishHeldPictures` runs with the report
    reminders every few minutes, and finishes whatever was last tried (`triedAt`) over two minutes ago:
    hiding (`hiddenAt` null) or putting back (`returningAt` set).
  - `GET /api/v1/admin/content-reports/:id/photo` shows it to an admin who chose to look (noted).
    403 once anyone has said someone in it may be under 18.
  - Reported with the reason "Someone may be under 18", or with `lock`, it's **locked**: it joins the
    locked photos, and its reports close when the authorities' reference is saved.
    Whoever added it can't post in chats, or add a profile photo or group picture, but only when we
    know who that was: a profile photo's member, or `ChatRoom.photoSetById`.
  - A gallery photo is hidden at the photo service, which keeps the files and can't show it again.
    Before that it's copied to private storage under `held-photos` and checked byte for byte
    (`keptRef`, `fingerprint`). If it can't be copied it's hidden all the same, and `canPutBack` is
    false. Lists of photos kept for a few minutes leave it out (`withoutHeld`), and it can't be set as
    a cover.
  - A profile photo or group picture is copied and checked in the same way, and only then is the
    public one deleted.
  - The report is saved first. If the photo service is slow or can't be reached, `hiddenAt` stays
    empty (`ready: false`) and the report reminders check (every 5 minutes) tries again, the ones
    tried longest ago first (`triedAt`).
  - An admin can't lock a picture that was added after the report.
  - **A photo locked by mistake** (`lib/lockedByMistake.js`, `lib/undoLock.js`). In `locked`,
    `mistake` is null (the reference is saved, or it's still being hidden), `{ can: false, why }`, or
    `{ can: true, answers: [{ key, label, hint }], after, seen }`: who may have told us, what happens
    if it's put back, and a stamp for all of that.
    `POST /api/admin/held-photos/:id { action: 'mistake', because, told, seen }` puts it back →
    `{ ok, said }`: `because` is an answer's `key`, `told` what they said (up to 1,000 characters).
    It's all checked again: 409 with the reason in words if `seen` is out of date, a report says
    "Sexual or explicit content", or the authorities' reference is saved. When both happen at once,
    the reference wins; saving it on a photo that was just put back locks that again.
    - It takes off only what the lock did. The photo stays hidden while there's another report about
      it, or if an admin had removed it. Whoever added it can post again only if a lock is what
      stopped them (`HeldPhoto.stoppedAt` is their `chatBannedAt`); if a lock from before that
      column doesn't show it, they stay stopped and `after` says so.
    - An admin can't put back one they added themselves: `can` is false for them, and it's a 409.
    - The record of the lock, and of who undid it, when and why, is kept for two years (`UndoneLock`),
      or longer while the photo is locked or has an open report (`lib/oldMistakes.js`, set off by
      `/api/internal/report-reminders`). Nobody can look at a photo that has ever been locked, also
      after that (`HeldPhoto.wasLocked`). A gallery photo can't be put back yet.
    - Nobody has looked at one that was put back this way (`HeldPhoto.unchecked`), so a new report
      hides it again until an admin decides, as if it were the first: any report in a chat, and one
      about the picture for a profile photo or group picture. It isn't a lock. `dismiss` puts it
      back, and after that it's like any other; if a report says "Sexual or explicit content",
      `dismiss` is refused, and it can be removed for good or locked.
    - A report that says "Sexual or explicit content" counts whenever it's sent, also by someone who
      had reported the photo already: the two are kept in one report. It's kept with the photo too
      (`HeldPhoto.saidSexual`), as a chat's reports go when the chat is deleted.
    - Whatever else they say about a locked photo is kept as well, with "under 18" first: `A. Reported
      before that: B` or `A. Reported after that: B` (`joinedReason`, `splitReason`). When the lock is
      undone, B stays open as a report. A report that was dealt with isn't added to: a new one is made.
    - Run the `locked_by_mistake` migration before deploying the chat server or the website. It only
      adds (three columns and a table), and fills in `saidSexual` for the photos that are there.
  - In `locked`, `kept: false` means there was no file left to copy, and `others` has what anyone
    else who reported it said.
  - Run the `locked_pictures` and `put_pictures_back` migrations before deploying the chat server or
    the website.
- `PATCH /api/v1/me` `{ bio?, preferredName?, shareFirstName?, instagramHandle?, acceptTerms?, generalPhotoConsent?, groupFaceConsent?, otherFaceConsent?, taggingConsent? }` (the four photo preferences are booleans and set `consentUpdatedAt`; `GET` returns them as `photoConsents`, `null` = not answered).
  `instagramHandle: ''` or `null` clears it (stored as a `noinsta_…` stand-in, never shown: `instagram` is then `null` in every public member shape). `preferredContactMethod`: 3–200 characters, the website's limit (2026-12-21).
- `POST /api/profile/password` `{ currentPassword, newPassword, pushToken? }` → `{ changed, token }`: other sign-ins end, use the new token (see api-reference.md). The member's other push tokens are removed; send this phone's Expo `pushToken` to keep it (2026-12-21).
- `DELETE /api/v1/me` `{ password }` → deletes the account and the member's photos (App Store requirement).
- Avatar (public profile picture, via Pinstripe):
  1. `POST /api/v1/me/avatar` → `{ upload: { url, token, kind, field } }`
  2. POST the image to `upload.url` as multipart (`file`, `kind=avatar`) with `Authorization: Bearer <upload.token>` — straight to Pinstripe
  3. `PUT /api/v1/me/avatar` `{ photoId }` → sets it; `DELETE` removes it
- `POST /api/v1/push-tokens` `{ token, platform: "ios"|"android" }` (signed in) / `DELETE` `{ token }`
  (2026-12-21: no sign-in needed, so a phone whose sign-in has already ended can
  still stop pushes; knowing the Expo token is the proof, and only that row
  goes. `400` if it isn't an Expo push token, else `{ ok: true }`).
  Push tokens are also removed when a member's sign-ins end: password change
  or reset (that member's), "log everyone out" (everyone's). The app registers
  again after it next signs in.
- `GET /api/v1/me/evenings` → "Your evenings", as the website's dashboard (2026-12-01):
  `{ gentsMet: [{ member, nights }], gentsMetCount, nightsAttended: [card + photoCount?], nightsAttendedCount }`.
  `gentsMet`: everyone at one of your past nights (public member shape), most nights
  together first, then by name, at most 24 (`filter=met` on the members wall has them all).
  `nightsAttended`: past published nights you had a confirmed place at, newest first, as
  event cards (below); the latest 12 carry `photoCount` when the gallery answers
  (`nightPhotoCount`: 2.5 s timeout, cached 5 min per night). 3 DB queries.
  `Cache-Control: private, no-cache` (2026-12-21: was `max-age=60`; iOS's URL cache isn't keyed by sign-in).

## Events
- `GET /api/v1/events?scope=upcoming|past` → event cards (`lib/eventFields.js` `toEventCard`):
  `id, slug, title, subtitle, location, startTime, endTime, signupDeadline, capacity,
  coverImageUrl, coverFocus, colours, createdAt, attendeeCount, spotsLeft, myRsvp`.
  `createdAt` (when the night was announced) feeds `currentNight()`'s rule: the
  morning after leads until a new night is announced. Past cards: the latest 12
  carry `photoCount` when the gallery answers within 2.5 s (the same cached
  count as the website’s What’s on shelf); missing means unknown. 2 DB queries (Prisma loads your RSVP separately).
- `GET /api/v1/events/:id` → detail; `attendees` only shown to confirmed attendees and admins; `canChat`;
  `attendeeCount`/`spotsLeft` count every confirmed place, placeholders included (as the list and
  the RSVP's capacity check do); `attendees` (faces) leave placeholders out (2026-12-21);
  `createdAt`; past nights add `photoCount` as above. 3 DB queries (was 4: your RSVP now comes with the guest list).
- `POST /api/v1/events/:id/rsvp` `{ specialRequests? }` / `DELETE` → RSVP / cancel.
  Same rules as the website (`lib/rsvp.js`). Confirming joins the event chat.
- `GET /api/v1/events/:id/gallery` → Pinstripe details (`apiBase`, `siteSlug`,
  `eventId`, `eventSlug`, `pass`, `uploaderName`); the app then lists and uploads photos directly
  with the Pinstripe API, as the website does. `?assets=1` (admins): the promo gallery.

### Gallery passes (2026-12-22)
Galleries are for members, so Pinstripe can ask for a pass (its `MEMBERS_ONLY_SITES`
setting; with it off, passes are ignored). Only our server makes them (`lib/galleryPass.js`,
signed with a key derived from `PINSTRIPE_MANAGEMENT_TOKEN`), where it already decides who
sees a gallery. A pass is for one gallery of one site, and says whether photos can be added.
- Send it to Pinstripe as `Authorization: Bearer <pass>` when listing photos and asking for an
  upload token. Never put it in an address or a log. The upload itself uses the upload token.
- It lasts 12 to 13 hours. When Pinstripe answers `401 { code: 'gallery_pass_required' }`, get a
  new one from the same place and try once more (`mobile/src/lib/passFetch.js`, copied to
  `lib/passFetch.js`). `pass` is `null` on a site without the management token: send nothing.

| Where | Who | Pass |
|---|---|---|
| `GET /api/v1/events/:id/gallery` `gallery.pass`, and the website's gallery page | members with a confirmed email, published nights | see and add |
| the same with `?assets=1` | admins with a confirmed email | see and add |
| `GET /api/v1/admin/cover-options` `thisNight.galleryPass`, `thisNight.assetsPass`, `venueNights[].galleryPass` | admins, drafts too | see; `assetsPass` also adds, with a confirmed email |
| `GET /api/v1/admin/events/:id/gallery-pass` (`?assets=1` for promo photos) → `{ gallery: { eventSlug, pass } }` | admins, drafts too: a new pass for the above and the admin photo pages | as above |

## Members
- `GET /api/v1/members?filter=everyone|new|met|going&q=&cursor=&limit=60` → the members wall,
  as the website's `/members` (2026-12-01). Everyone but you, no placeholders, by name
  (`new`: joined in the last 30 days, newest first; `met`: been to a night with you;
  `going`: going to the next night, falls back to `everyone` when there's none).
  `q` (2+ characters) searches first/preferred name, shared surnames and Instagram, and
  combines with the filter. `for=chat` (2026-12-23) is for picking people to message or
  add to a group: only members who are on the app (below). `limit` 1–100.
  Reply: `{ members, filter, total, clubTotal, metCount, nextNight: { id, title, startTime } | null, nextCursor }`.
  Each member: the public shape plus `met`, `nightsTogether` (past nights with you),
  `nightsCount` (past nights), `joined` ("November 2026", London time), `newThisWeek`,
  `note` (the wall's line: "New this week", "Joined in November", "4 nights", "On the
  team", "No nights yet"). `clubTotal` (everyone, you included) only on the unfiltered
  wall. `cursor` is opaque: pass back `nextCursor` (null on the last page).
  3 DB queries (met counts + next night together, then members with their night
  counts). `Cache-Control: private, no-cache` (2026-12-21: was `max-age=60`; iOS's URL cache isn't keyed by sign-in).
- `GET /api/v1/members/:id` → profile: name, `avatarUrl`, bio, `memberSince`,
  `eventsAttended`, `instagram { handle, url }`, `canMessage`, `blockedByMe`, `isMe`, and
  the nights you share, as the website profile: `nightsTogether` (event cards with
  `isPast`: nights you're both going to, soonest first, at most 3, then nights you've both
  been to, newest first, at most 9), `nightsTogetherCount` (all past ones) and
  `bothGoingCount`. Empty on your own profile. No posts. 4 DB queries, run together.
  No cache (block/unblock reloads it). `blockedByMe` is your own block, also when they've
  blocked you too (2026-12-22); being blocked only shows as `canMessage: false`.
  `onApp` (2026-12-23): they've come in to the new app or website (finished or skipped the
  welcome story, or read a chat; `lib/onApp.js`). Until then `canMessage` is false, the chat
  server refuses a DM or a group with them (`not_on_app`), and the community chat doesn't
  list or mention them. A night's chat still does.
- `GET /api/v1/me/blocks` → `{ blocked: [userId] }`, the members you've blocked (2026-12-22,
  for the website's chat). Read-only: blocking is the chat server's `block` and `unblock`, as
  it keeps each open connection's blocks in memory. The website's profile page, which has no
  chat open, connects just for that (`sendBlock`, `lib/chatBlocks.js`).
- Never exposes email, phone, consents or the private reference photo (`lib/publicProfile.js`);
  `e2e/app-gaps.e2e.test.mjs` checks.

## Chat (WebSocket, `chat-server/`)
Connect to `wss://<chat host>/ws`, then send `{ "type": "auth", "token": "…" }`
within 10 seconds. Every request may carry a `ref`, echoed in the reply.

| Send | Reply / effect |
|------|----------------|
| `rooms` | `rooms` — event chats + DMs, with `unread`, `unreadMentions` and `muted`, newest first |
| `join {roomId}` or `join {eventId}` | `joined` — last 50 messages, `hasOlder`, `canPost`, `muted` |
| `dm {userId}` | `joined` — opens (or creates) the DM with that member |
| `history {roomId, before?, beforeId?}` | `history` — 50 older messages (no `before`: the newest 50), `hasOlder` |
| `history {roomId, after, afterId}` | `history` — the next 50 newer ones, `hasNewer` |
| `history {roomId, around}` | `history` — a message id with up to 25 either side, `hasOlder`, `hasNewer`; `not_found` if it isn't in the chat |
| `search {roomId, q, before?}` | `search` — `results`, newest first, at most 30, and `more` |
| `send {roomId, clientId, body?, mentions?, imageUrl?, replyToId?}` | `sent` to you, `message` to others; retries with the same `clientId` aren't duplicated |
| `announce {roomId, clientId, body}` | admins, event chats only; pushes even to muted members |
| `edit {messageId, body, mentions?}` | `edited` to you and the chat; never a push |
| `mention_candidates {roomId, q}` | `mention_candidates` — `people: [{id, name, handle, photoUrl}]`, at most 8 |
| `mute {roomId, muted}` | `muted {roomId, muted}` to you and to your other devices |
| `read {roomId}` · `typing {roomId}` | |
| `delete {messageId}` | own messages; admins in event chats (not DMs) |
| `report {messageId, reason}` · `block {userId}` · `unblock {userId}` | |

Server-pushed: `message`, `deleted`, `typing`, `muted` (from another of your devices), `removed` (RSVP cancelled),
`rooms_changed`, `error {code, message}`.

**The chat list (2026-12-22).** `rooms_changed` means "ask for `rooms` again". It's sent to every
connected member who has the chat in their list when a message arrives, is deleted, or is the
latest one and is edited (a new message isn't told where the chat is open, as it's there already).
The first goes at once, then at most one every 2 seconds per chat (10 in the community chat)
covers any that follow; people who've blocked the sender aren't told. Clients put requests
together too (`mobile/src/lib/chatList.js`, copied to `lib/chatList.js`).
`rooms[].lastSender` is who sent the message the row shows, `{id, name}` or null; the row
never shows one from someone you've blocked.
For the community chat each connection hears at its own moment within 5 seconds.

Rules: event chats are open to confirmed attendees and admins. Any member can DM
any member who's on the app (2026-12-23, else `not_on_app`). DMs are private to the two people (admins can't read them). A block
in either direction stops both sides posting in that DM and hides the blocked
person's messages in group chats.

### Mentions (2026-12-22)

`mentions: [{userId, offset, length}]` sits beside `body` on `send`, `announce`, `edit`
and every message. Offsets are UTF-16 code units (JavaScript string positions) over
`body` as stored; the slice starts with `@`. Groups, night chats and the community
chat; not DMs, and no `@everyone`.

- The server drops, without an error, any mention that isn't a well-formed slice,
  overlaps another, or names yourself, someone who can't read the chat (or hasn't
  confirmed their email) or someone blocked either way. At most 20 a message.
- `mention_candidates` answers only in a chat you can read, with people it would
  accept, matched on the name and handle members see.
- A new message sends each person it mentions one push, "Alfie mentioned you in …",
  even with the chat muted and in the community chat, unless they have the chat open
  now. They don't get the usual push as well. An edit never pushes.
- `rooms[].unreadMentions`: unread messages that mention you, deleted ones left out,
  none from before you were a member.
- When a `read` clears unread messages or mentions, your other connections get
  `rooms_changed`.
- `send` and `announce` on one connection are handled one at a time, in order, so
  messages sent together (an outbox after reconnecting) keep their order. Other
  requests don't wait for them.
- An `edit` without `mentions` (an old build) keeps those whose words didn't move.
- `ChatMessage.mentions` (JSON, null for none). Without that column the chat server
  runs as before and mentions are plain text; it looks for it every 30 seconds.
- All optional: an old app or server ignores the new fields. Against an old server
  `mention_candidates` fails with `unknown_type` and no picker shows.
- The rules live in `chat-server/src/mentions.js`; the message box's in
  `mobile/src/lib/mentions.js` and its copy `lib/chatMentions.js`.

### Search inside a chat, and jumping to a message (2026-12-22)

- `ready` lists what the server can do in `features: ["search"]`. Without it (an older
  server) the app and website show no Search, and a quote's original is found by loading
  earlier pages, as before.
- `search`: messages in one chat whose `body` has `q` in it, whatever the case. `q` is
  2–100 characters (longer is cut), taken literally (`%` and `_` too); `'` and `’` match
  each other. The next page: `before`, the last result's id.
  Results are `{id, kind, body, photo, createdAt, sender: {id, name, photoUrl} | null}`.
- The same access as `history`, less: deleted messages, group events ("Leo joined"),
  anything from before you were a member (as the unread count has it) and people you've
  blocked. `history` itself has no such start: you can scroll back past it.
- Errors: `too_short`, `forbidden`, `not_found` (a `before` you couldn't have been given; one
  deleted since is fine) and
  `rate_limited` (30 searches in 10 seconds on a connection, which run one at a time).
- `history` with `around` has a limit of its own: 30 in 10 seconds. Other pages have none.
- It marks nothing read. No index: a search with no match in a chat of 200,000 messages
  takes about 0.13 s.
- `beforeId` and `afterId` settle messages sent in the same instant. History pages are full
  even when they'd have had messages from people you've blocked.
- The list on screen is one unbroken run of messages, whatever is loaded, jumped to or
  arrives meanwhile: `mobile/src/lib/chatWindow.js`, with its copy `lib/chatWindow.js`. The
  search itself is `chatSearch.js`, beside each of them.

## Website → chat server notifications

The website sends `pg_notify('mg_chat', …)` (`lib/chatNotify.js`) so changes
apply to open chats immediately:
- `{ type: "message_deleted", roomId, messageId }` — admin removed a reported message
- `{ type: "user_changed", userId }` — chat ban/unban, read receipts, or a changed email
  address (the server reloads the member, and closes their connections if the
  address has to be confirmed)
- `{ type: "room_changed", roomId, photoUrl }` — a chat's picture changed, or a night's cover
- `{ type: "avatar_gone", userId }` — a member's profile photo was taken down: open chats and
  lists show their initial (sent to clients as `avatar_gone`, without the photo's address)

## Push from the website

`lib/expoPush.js` sends Expo pushes: RSVP reminders (push first, email
fallback via `lib/email.js`) and a "new event" alert when an admin creates an event. Optional
`EXPO_ACCESS_TOKEN` if enhanced push security is on in the Expo account.
