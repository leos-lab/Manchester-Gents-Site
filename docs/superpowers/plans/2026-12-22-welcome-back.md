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

### Task 4: The story, on the website and in the app

Starts when Leo approves `documentation/mockups/whats-new-story.html`. Its steps are added here then, from the approved mock-up.
