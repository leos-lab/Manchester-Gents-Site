# Welcome back Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Existing members confirm their email address at their first sign-in after launch, then see what's new once.

**Architecture:** Reuses the email check (`lib/emailVerification.js`, `/verify-email`, the app's `check-email`). A launch-day script clears the assumed confirmations on live. The story is a client component over the member pages, planned in full once its mock-up is approved.

**Tech Stack:** Next.js 15 on Workers, Prisma 6, Expo app, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-22-welcome-back-design.md`

## Global Constraints

- Work on `dev`. No deploys and no migrations on any shared database without Leo's OK.
- Older app builds keep working: new API fields are additive.
- UK English, sentence case, curly apostrophes in copy.
- Screens and API never say a link was sent when it wasn't.

## Review Focus

- The screen opened twice at once (two tabs, React's double mount): one email, no error shown. (Task 1)
- The link can't be sent: the member is told, and can try again or change address. (Task 1)
- A reset link emailed to an address that has since changed: doesn't confirm the new one. (Task 2)
- A reset link made by an admin: doesn't confirm. (Task 2)
- The script run twice, or after some members have confirmed: nobody who has confirmed is asked again. (Task 3)

### Task 1: The link sends itself, with words for existing members

**Files:** `lib/email.js`, `lib/emailVerification.js`, `app/api/email/resend/route.js`, `app/api/v1/me/route.js`, `app/verify-email/page.js`, `components/VerifyEmail.js`, `mobile/app/check-email.js`, `test/emailVerification.test.mjs`

**Interfaces:** `sendEmailConfirmation(user)` uses the optional `user.welcomeEmailSentAt`; `sendEmailConfirmationEmail({ …, existing })`; `/api/v1/me` gains `existingMember: boolean` while unconfirmed; `<VerifyEmail member={{ …, existing }}>`.

- [x] Tests: an existing member's email has the subject "Confirm your email for Manchester Gents" and says "You’re still a member"; a new member's doesn't; `/me` says `existingMember` true, false, then nothing once confirmed; the page says "Sending your link" (never "We’ve sent" or "couldn’t") while no link has gone; it has the existing member's words only for them.
- [x] See them fail, implement, see them pass.
- [x] The app's screen: the same, once per opening.
- [x] Commit.

### Task 2: Resetting a password by email confirms the address

**Files:** `prisma/schema.prisma`, `prisma/migrations/20261223100000_reset_link_sent_to/migration.sql`, `lib/passwordReset.js`, `lib/emailVerification.js`, `app/api/auth/forgot-password/route.js`, `app/api/auth/reset-password/route.js`, `test/passwordResetConfirms.test.mjs`

**Interfaces:** `createPasswordResetToken(userId, { expiryMinutes, sentTo })`; `confirmFromOtherLink(userId, email)` in `lib/emailVerification.js`: confirms if not confirmed yet, sends the welcome email if it never went, and updates a supporter's address.

- [x] Tests: emailed link confirms and sends no second welcome to an existing member; a new member gets their welcome email; an admin's link doesn't confirm; a link to an older address doesn't; an address already confirmed keeps its date.
- [x] See them fail, implement, see them pass. Commit.

### Task 3: The launch-day script

**Files:** `scripts/ask-to-confirm-email.mjs`, `test/askToConfirmEmail.test.mjs`, `documentation/LAUNCH-TODO.md`

**Interfaces:** exports `askToConfirm(client, { yes, undo })` → `{ database, found, changed }`; `client` has `query(sql)` as `pg` does.

- [x] Tests: refuses `manchester_gents_uat`; a dry run writes nothing; `--yes` and `--undo` run the right statement in a transaction.
- [x] See them fail, implement, see them pass. Try the SQL on real Postgres. Commit.

Leo approved all of these on 2026-12-22 ("Yes, build it all"). Local only: nothing is pushed, deployed or migrated on a shared database.

### Task 4: Support the club, for signed-out visitors

**Files:** `app/support-the-club/page.js`, `SupportPage.js`, `page.module.css`, `test/supportPage.test.mjs`. Mock-up: `documentation/mockups/support-signed-out.html`.

- [ ] Test: signed out gets the page (no redirect), with "Sign in to support the club" to `/login?redirect=%2Fsupport-the-club`, "Join the club", and no member's name, photo, id, `quiet` count or Stripe key anywhere in it. `?thanks=1` and `?back=1` still go to sign in. `metadata.robots.index` is false.
- [ ] `SupportPage` takes `visitor`. `page.js` gives it only `count`, `summary` and `costs`.

### Task 5: No black corners

**Files:** `lib/cropImage.js`, `components/ProfilePhotoUploader.js`, `lib/memberAvatar.js`, `app/api/v1/me/avatar/from-reference/route.js`, `app/api/register/route.js`, `lib/findCrop.mjs`, `scripts/square-reference-photos.mjs`, tests.

Workers can't process images, so the matching can't run in the site itself.

- [ ] The uploader saves a square JPEG. (Every place that shows a crop takes a square: round ones are rounded by CSS, and admin's frames lose their empty corners.)
- [ ] `avatarFromPhoto(userId, photoId, { originalId })`: when Pinstripe says the crop is a PNG and there is another original, use the original, which Pinstripe crops round the middle of interest. Never black corners, whatever has or hasn't been run.
- [ ] `findCrop(original, crop)` returns `{ left, top, size, error }` or null; `scripts/square-reference-photos.mjs` replaces each old circle with the matching square from the original. Dry run unless `--yes`; keeps the old crop's id in a file so `--undo` can put it back; prints counts, never names.

### Task 6: What the story needs from the server

**Files:** `prisma/schema.prisma` + migration `20261223110000_whats_new_seen`, `lib/sessionVersion.js`, `lib/auth.js`, `lib/whatsNew.js`, `app/api/v1/me/route.js`, `app/api/v1/me/whats-new/route.js`, `app/api/register/route.js`, tests.

- `User.whatsNewSeenAt DateTime?`. `session.whatsNew` is true for a confirmed member who hasn't seen it. `me.whatsNewSeenAt`; `PATCH { whatsNewSeen: true }`. Set at sign-up.
- `whatsNewStory(userId)` returns `{ firstName, initial, night, met, photos }`; the API gives the app the same. Never anything about support.
- `night` is the real next night's sentence, or null: the story then says "your next night" rather than naming one that isn't there.

### Task 7: The story on the website

**Files:** `components/story/{WhatsNew,Story,Lights}.js`, `story.module.css`, `scenes.js` (shared with the app by copy), `lib/avatarUpload.js` (from `ProfileHeader`), `app/layout.js`, tests.

- `WhatsNew` (server, in a Suspense, only when `session.whatsNew`) loads it; `Story` (client) shows it except on the pages open before the email check and in admin.
- `storySlides({ needsPhoto, support, stores, ... })` is a plain function, tested for order and words.

### Task 8: The story in the app

**Files:** `mobile/app/whats-new.js`, `mobile/src/components/story/*`, `mobile/src/lib/{story,scenes}.js`, `mobile/app/_layout.js`, `ReadReceiptsNote.js`, tests.

- `whatsNewStep(me)`: `'story'` when `whatsNewSeenAt` is null, else `'photo'` when there is no avatar and `avatarPromptDoneAt` is null, else null. An older server (no such field) never gets the story.

### Task 9: The confirm link opens the app

**Files:** `lib/appLinks.js`, `app/.well-known/{apple-app-site-association,assetlinks.json}/route.js`, `middleware.js`, `mobile/app.config.js`, `mobile/app/verify-email.js`, tests.

- Both files answer on every host with no redirect (Apple doesn't follow them), "coming soon" or not. Only `/verify-email` with a `token`: without one, that page is the website's own.
- Each build claims its own host. The app's screen posts the token, then carries on to Home and the story if signed in, or to Sign in.

### Task 10: Check it all, then the docs

- [ ] Every unit test, lint, a production build, the local stack in Chromium and WebKit, the iPhone and Android simulators. A fresh reviewer reads the whole diff. Then the docs and KB.

## Review Focus

- A member closes the tab halfway: they see the story again next time, never a half-finished state.
- Saving "seen" fails: the story still closes.
- The photo can't be copied or uploaded: it says so on the slide, and "Not now" still works.
- Someone who has met nobody, or whose last night has no photos: the lights still look right.
- The confirm link is opened by someone signed in as another member, or signed out, or twice.
