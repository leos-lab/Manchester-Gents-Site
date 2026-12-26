# Authentication & Consent Flows

## Credentials-Based Auth
- **Provider:** NextAuth Credentials (`lib/auth.js`).
- **Identifiers:** Users can sign in with either email or Instagram handle (with or without `@`).
- **Passwords:** Bcrypt hashed with 12 salt rounds (`lib/password.js`).
- **Session strategy:** JWT; session object enriched with `id`, `role`, and `instagramHandle`.
- **Protected routes:** Server components fetch sessions via `getServerSession(authOptions)`; unauthenticated users are redirected (e.g., `/dashboard`, `/profile`, `/admin`).

### Registration Flow
1. **UI:** `components/AuthForm.js` collects email, Instagram handle, password, first & last name, optional preferred name/phone, a private suited photo upload (with in-app circle cropper), and all consent toggles.
2. **Validation:** Client uses Zod schema (`registerValidation`) mirroring `registerSchema`.
3. **API:** `POST /api/register` parses payload with `registerSchema` and creates user with consent metadata.
4. **Auto-login:** After successful creation, the form calls `signIn` silently and redirects to `/dashboard`.
5. **Data stored on User:** First/last name, preferred name, consent booleans, private `profilePhotoUrl`, `termsSignedAt`, and `consentUpdatedAt` set at registration time.

### Login Flow
1. **Form:** `LoginForm` accepts email/Instagram handle + password.
2. **Authentication:** NextAuth checks credentials and loads user via Prisma.
3. **Session:** Session data includes `user.id`, `role`, `instagramHandle`, name metadata, and the computed display name that respects preferred-name privacy.

## Consent Lifecycle

### Storage
- All consent booleans live on the `User` record.
- `termsAgreed` signals that all guideline flags are `true`.
- `termsSignedAt` is the first time they agreed, and stays. `guidelinesVersion` and `guidelinesAgreedAt` are the version they agreed to last, and when.
- `consentUpdatedAt` tracks the most recent profile update.
- `profilePhotoOriginalUrl` stores the full-resolution upload; `profilePhotoUrl` stores the cropped, low-resolution version used for previews (never shared with other members). Both are `pinstripe:<photoId>` references to private photos on the home server.

### Agreeing to the community guidelines
Everyone has to agree to them to use the website or the app.

1. **The short version** is what they agree on: `lib/guidelinesShort.js`, seven points with a link to the full guidelines just above "I agree". Agreeing there is agreeing to the full guidelines, and the page says so. The website shows it at `/guidelines/short`, the app at `/info/guidelines-short` (from `GET /api/v1/content`). The full guidelines (`lib/guidelinesContent.js`, `/guidelines`) have nothing to press: they lead back to the short version.
2. **Members who haven't agreed to the version as it is now** (`guidelinesDue`), older versions and never alike, are asked on a slide of the "what's new" story straight after 18 or over, or on that slide alone if they've seen the story. There's no way past it: whatever a link or a notification opened, it comes back over that (`storyWaits` on the website, `asksAgain` in the app). It offers "See the short version" and "Sign out". After "Sign out" they can sign out or delete their account.
3. **Open without agreeing:** signing out, the guidelines, privacy and photography pages, deleting their account (`/delete-account` does it there), signing-in help, and supporting the club, where a payment can be cancelled.
4. **New members** agree to the same short version as they join, on the website and in the app. Both still send the five `terms…` fields, which older copies of the app also send.
5. "I agree" (`PATCH /api/v1/me { acceptTerms: true }`) saves the version and date. Nights they've booked stay booked. A new booking needs them to agree first.
6. **When they change:** change `GUIDELINES_VERSION` in `lib/guidelinesVersion.js`, and the short version if it's affected. Everyone is then asked once more. Only for a change worth asking everyone about. Nobody is emailed or sent a notification.

Never ask anyone to say they've read something: they agree to it.

### Updating Consents
- **Profile Page:** `/profile` surfaces `ProfileOverview` for read-only context and an edit CTA. Selecting edit reveals `ProfileForm`, prefilled from Prisma, allowing updates to names, phone, private photo, and consent toggles.
- **API:** `PATCH /api/profile` validates payload via `profileUpdateSchema` and updates the user row.
- **UI Feedback:** Form displays success/error messaging and shows last updated timestamp.
- **LLM note:** Whenever profile consent fields change, update `profileUpdateSchema`, `ProfileOverview`, `ProfileForm`, and relevant documentation.

### RSVP Requirements
- `POST /api/events/{eventId}/signup` checks:
  1. User is authenticated.
  2. Signup deadline and capacity constraints.
  3. Whether an RSVP already exists.
  4. They've agreed to the community guidelines as they are now (rejects with guidance to agree on their profile if not).
- If valid, creates an `EventSignup` record, optionally storing `specialRequests`.
- `DELETE /api/events/{eventId}/signup` removes the RSVP, surfacing user-friendly messages when nothing is found.

### Special Requests
- Optional per-RSVP notes (e.g., dietary needs) can be supplied via the RSVP UI.
- Stored only on `EventSignup.specialRequests`.
- Members can add/remove notes each time they reserve a spot.

## Admin Access Control
- Admins identified by `user.role === 'ADMIN'`.
- Navbar shows an `Admin` link for admins only.
- `requireAuth('ADMIN')` helper (in `lib/auth.js`) is used by admin API routes to guard create/update/delete actions.

## Session Security Notes
- **`NEXTAUTH_SECRET`:** Must be set in all environments; used to sign JWTs.
- **Callback behaviour:** `session` callback injects `role`, `instagramHandle`, `id` into session for easy access.
- **Sign-ins are noted** (`lib/analytics/signIns.js`): signing in adds a `SignIn` row (when, and that it was the website), whose random id travels as `signInId` in the cookie and session. The app's sign-ins too, where `COUNT_APPS` is `1`: iPhone or Android and the versions, with the id as `sid` in its token (`documentation/app-api.md`). Signed-in requests move its "last used" at most every 5 minutes, and signing out on the website ends it (the app doesn't tell the server). If any of this fails, signing in and out work as usual.
- **Logout:** Uses `signOut({ callbackUrl: '/' })` returning user to home page.

## Password Resets
- **Request flow:** Members visit `/forgot-password` (form validates `identifier` with `passwordResetRequestSchema`) which POSTs to `/api/auth/forgot-password`. API looks up the user by email/Instagram handle, deletes previous tokens, and creates a new `PasswordResetToken` valid for 60 minutes by default (`PASSWORD_RESET_TOKEN_TTL_MINUTES` override).
- **Delivery:** `sendPasswordResetEmail` sends the reset link via SMTP (`EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`). If SMTP is missing, the link is logged server-side for local testing; it is never returned to the client.
- **Reset flow:** `/reset-password?token=...` surfaces `ResetPasswordForm`, which verifies the token via `GET /api/auth/reset-password?token=` and submits the new password to `POST /api/auth/reset-password` (`passwordResetSchema`). The token must be unused and unexpired. A link we emailed also confirms that address (`PasswordResetToken.sentTo`, `confirmFromOtherLink`); one an admin made to send by hand doesn't.
- **Session hygiene:** After a successful reset, the user’s password hash is updated and `bumpUserSessionVersion()` ends all of that member’s sessions (and their noted sign-ins), forcing re-authentication.
- **Placeholders:** Placeholder users are ignored for reset requests to avoid emailing throwaway placeholder addresses.

## LLM Guidance
- When modifying authentication (e.g., adding OAuth providers), update:
  - `lib/auth.js`
  - `components/AuthForm.js` and `app/login/page.js`
  - This document (new flows, required fields)
  - `documentation/architecture.md` if stack changes.
- Any consent schema change must be reflected in:
  - Prisma schema & migrations.
  - `registerSchema` / `profileUpdateSchema`.
  - `AuthForm`, `ProfileForm`, `EventSignupButton` (if RSVP requirements change).
  - `documentation/data-model.md` and this file.***
