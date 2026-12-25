# Data Model Reference (Prisma + Domain)

## Entities

### User
Stores member identity, authentication, and consent preferences.

| Field | Type | Notes |
|-------|------|-------|
| `id` | `String` (cuid) | Primary key. |
| `email` | `String` | Unique, lower-case. Used for login + comms. |
| `instagramHandle` | `String` | Unique handle without leading `@`. |
| `passwordHash` | `String` | Bcrypt hash. |
| `firstName` | `String?` | Member’s real first name (required on signup). |
| `lastName` | `String?` | Member’s real last name (required on signup). |
| `preferredName` | `String?` | Alternative name used when the member opts not to share their first name (required if `shareFirstName` is false). |
| `name` | `String?` | Computed display name (preferred or first name based on privacy setting). |
| `fullName` | `String?` | Convenience string combining first and last name. |
| `shareFirstName` | `Boolean` | Whether first name can be shown to other members. |
| `phoneNumber` | `String?` | Optional contact number. |
| `profilePhotoUrl` | `String?` | `pinstripe:<id>` — cropped private reference photo (400×400 PNG), shown only to the member and admins. |
| `profilePhotoOriginalUrl` | `String?` | `pinstripe:<id>` — full-resolution private reference photo for the admin team. |
| `avatarUrl` / `avatarPhotoId` | `String?` | Public profile picture (Pinstripe, through its CDN) shown on member profiles and in chat. |
| `generalPhotoConsent` | `Boolean?` | Consent for any media capture (may be `null` for placeholders or when not set). |
| `groupFaceConsent` | `Boolean?` | Consent for including face in group shots (nullable for placeholders). |
| `otherFaceConsent` | `Boolean?` | Consent for close-ups / individual shots (nullable). |
| `taggingConsent` | `Boolean?` | OK to tag on social posts (nullable). |
| `isPlaceholder` | `Boolean` | Marks lightweight records created for historical attendees. |
| `isTest` | `Boolean` | An automated test account (the e2e members, set by `e2e/setup.mjs`). Their RSVPs, reports and beta requests don't push to admins, and a guest list holding only test members shows no test-site warning. Returned by admin APIs only. |
| `termsConsentCulture`, `termsSafeSpace`, `termsNoHate`, `termsPrivacy`, `termsGuidelines` | `Boolean` | Individual agreements to key guidelines. |
| `termsAgreed` | `Boolean` | They've agreed to the community guidelines, in some version. |
| `termsSignedAt` | `DateTime?` | The first time they agreed. Never changed once it's there. |
| `guidelinesVersion`, `guidelinesAgreedAt` | `String?`, `DateTime?` | The version they last agreed to (`lib/guidelinesVersion.js`) and when. Empty for members who agreed before versions were kept. |
| `guidelinesLaterAt` | `DateTime?` | When they last said "Not now" to being asked about a new version. Cleared when they agree. |
| `consentUpdatedAt` | `DateTime?` | Timestamp of last overall consent/profile update. |
| `role` | `Role` enum (`MEMBER`/`ADMIN`) | Access control. |
| `eventsSignedUp` | `EventSignup[]` | RSVPs. |
| `passwordResetTokens` | `PasswordResetToken[]` | Reset token records (cascade delete). |
| `createdAt`, `updatedAt` | `DateTime` | Automatic timestamps. `createdAt` starts again when a placeholder is claimed: a Stripe customer from before then is the earlier person's. |

### Event
Represents a social experience members can RSVP for.

| Field | Type | Notes |
|-------|------|-------|
| `id` | `String` | cuid. |
| `slug` | `String` unique | Friendly URL id (`/events/[slug]`). |
| `title`, `subtitle`, `description` | `String` | Marketing copy. |
| `location` | `String?` | Venue details. |
| `startTime`, `endTime` | `DateTime` | Scheduling. |
| `chatEnabled` / `chatLockedAt` | `Boolean` / `DateTime?` | In-app event chat on/off, and read-only once locked. |
| `galleryUrl` | `String?` | Optional URL to the post-event photo gallery. |
| `primaryColor`, `secondaryColor`, `accentColor`, `backgroundColor`, `textColor` | `String?` | Theme palette values. |
| `coverImageUrl` | `String?` | Optional hero asset. |
| `signupDeadline` | `DateTime?` | RSVP cutoff. |
| `capacity` | `Int?` | Optional cap (soft enforcement). |
| `published` | `Boolean` | Visibility toggle. |
| `attendees` | `EventSignup[]` | RSVP records. |
| `createdAt`, `updatedAt` | `DateTime` | Timestamps. |

### EventSignup
Represents a member’s reservation for a specific event.

| Field | Type | Notes |
|-------|------|-------|
| `id` | `String` | cuid. |
| `userId`, `eventId` | `String` | FK references with cascade delete. |
| `status` | `SignupStatus` enum (`CONFIRMED`, `WAITLISTED`, `CANCELLED`) | Default confirmed. |
| `note` | `String?` | Future extension placeholder. |
| `specialRequests` | `String?` | Member-provided note captured per RSVP. |
| `createdAt` | `DateTime` | Timestamp of reservation. |

### PasswordResetToken
Tracks password reset links issued to members.

| Field | Type | Notes |
|-------|------|-------|
| `id` | `String` | cuid. |
| `tokenHash` | `String` unique | SHA-256 hash of the reset token. |
| `userId` | `String` | FK to `User` (cascade delete). |
| `expiresAt` | `DateTime` | Expiry timestamp (defaults to 60 minutes ahead). |
| `usedAt` | `DateTime?` | Marked when consumed; prevents reuse. |
| `createdAt` | `DateTime` | Timestamp when the token was issued. |

### Supporter
A member who makes, or has started to make, monthly payments on the website (`lib/support/`). One row per member, kept after their payments stop, and removed once their payments have ended when they're made a placeholder, so whoever has the account next never gets their Stripe customer. If one is left over, saving the placeholder or claiming it removes it. Stripe is the record and the row a copy: it's always rewritten from what Stripe says now. No card details. Never sent to the app.

| Field | Type | Notes |
|-------|------|-------|
| `userId` | `String` | Primary key, FK to `User` (cascade delete). Payments are ended before an account is deleted or made a placeholder. |
| `stripeCustomerId` | `String` unique | Their customer at Stripe, which has their email address and `userId`. Deleted there when they leave, unless they've ever paid. |
| `subscriptionId` | `String?` unique | The subscription the row copies. |
| `status` | `String?` | Stripe's own word; `null` until they first pay (or if Stripe's message was lost, so leaving always asks Stripe). `active` and `past_due` get the badge. |
| `amountPence` | `Int?` | Monthly amount. Never shown to other members. |
| `since` | `DateTime?` | When the subscription started. |
| `paidUntil` | `DateTime?` | End of the current period. |
| `endsAt` | `DateTime?` | Set once they've cancelled. |
| `shown` | `Boolean` | Whether they show their badge and name (default `true`). |
| `checkoutAt` | `DateTime?` | When they last opened the payment window to join. |
| `createdAt`, `updatedAt` | `DateTime` | Automatic timestamps. |

**Empty this table in any copy of live data** (`DELETE FROM "Supporter";`). The rows point at real people's Stripe customers, and dev or UAT must never act on them.

### BetaTester, BetaTesterTick and BetaFeedback
For testing before launch, on dev and UAT only (Admin, Beta testers and `/selected-beta-tester`; the live site never reads them).
- `BetaTester`: someone chosen to test. `userId`, or `email` until they join with that address. `googleEmail` is the Android account an admin has to add in Play Console, `googleAddedAt` when they did. What lets them in is still `User.betaApprovedAt`.
- `BetaTesterTick`: a line of the list they've ticked (`task` is a key in `lib/testerTasks.js`; never reuse one).
- `BetaFeedback`: what they told us. Emailed to `TESTER_FEEDBACK_EMAIL` (uat@manchestergents.com unless set). `screenshotRef` is a private member photo.

### Analytics (`lib/analytics/`)
`SignIn` (one row per sign-in) and `SignInOptOut` belong to a member. `ActivityDay`, `PageVisit`, `WebJoin` and `AppInstall` hold no member. Nor does `SecurityCount` (`lib/securityCounts.js`): how many sign-ins and requests were turned away in each ten minutes, by kind, kept for 30 days.

**A member asks us not to keep how they sign in** (the privacy policy offers this). It's done by hand: add their row to `SignInOptOut`, which stops new rows, then delete what's there.

```sql
INSERT INTO "SignInOptOut" ("userId") VALUES ('<member id>') ON CONFLICT DO NOTHING;
DELETE FROM "SignIn" WHERE "userId" = '<member id>';
```

### Enums
- `Role`: `MEMBER`, `ADMIN`.
- `SignupStatus`: `CONFIRMED`, `WAITLISTED`, `CANCELLED`.

## Consent Strategy
- All long-lived consents sit on `User`. RSVP records only capture per-event requests.
- `termsAgreed` is set when all boolean guidelines are `true`.
- `termsSignedAt` is set once, the first time they agree. `guidelinesVersion` and `guidelinesAgreedAt` say which version they agreed to last, and when.
- `agreedToGuidelines(user)` (`lib/guidelinesVersion.js`) is the question to ask: agreed, and to the version as it is now. `termsAgreed` alone includes earlier ones.
- Registration requires agreeing to all terms and selecting each photo preference upfront.
- API guards (`/api/events/[eventId]/signup`) check `agreedToGuidelines` before creating RSVPs. A place a member already has is never touched.
- Private reference photos are stored via `profilePhotoUrl` and never shown in member-facing UI.

## Common Queries
- **Fetch next event:** `prisma.event.findMany` ordered by `startTime`, limited to future/published (see `app/page.js`).
- **Event detail with attendees:** `prisma.event.findUnique({ include: { attendees: { include: { user: { select: {...} } } } } })`.
- **User dashboard:** `prisma.eventSignup.findMany` + `prisma.event.findMany` for recommendations.
- **Profile load:** `prisma.user.findUnique` selecting consents and contact fields.

## Migration Workflow
1. Update `prisma/schema.prisma`.
2. Create migration (`npx prisma migrate dev --name <change>`).
3. Regenerate client (`npm run prisma:generate`).
4. Seed if necessary (`npm run prisma:seed`).
5. Document schema changes in `/documentation/data-model.md` and `auth-and-consent.md`.

## Seed Data
`prisma/seed.js` seeds:
- Admin user with fully accepted consents.
- Example event (`evening-of-style`) with palette + schedule.
Override admin credentials via `SEED_ADMIN_*` env vars before running `npm run prisma:seed`.

## Future Considerations
- If introducing waitlists or ticketing, expand `EventSignup` with additional status metadata.
- Consider history tables or audit logs if consent changes must be tracked over time.
- For integrations, surface `consentUpdatedAt` to external systems to know when to refresh preferences.***
