# Round 1 review: compliance (App Store, Google Play, UK GDPR / PECR)

Reviewed 2026-12-01 on branch `dev` at `f5bd55a`. Read-only: no code changed, nothing deployed, and no data changed except signing the e2e test accounts in and out of the dev simulator app. Prod (manchestergents.com) was not touched.

What was checked:
- **Code and config:** `mobile/app.config.js`, `eas.json`, `package.json`, the resolved Expo config (`npx expo config --type introspect`, which gives the real Info.plist strings and Android permissions a store build gets), the prebuilt `mobile/ios` project, the sign-up, sign-in, delete, report and block screens, the website policy pages, `/api/v1/me`, the chat server, `lib/email.js` and the Pinstripe-API member photo code on the N100 (read-only).
- **Website:** https://dev.manchestergents.com as guest and member at 1280 and 390 px.
- **App:** the dev build `com.manchestergents.app.dev` on the "MG Review Duo 2" simulator (iOS 27.2 runtime, Xcode 27.2 27B52), in the closed, open and half-open (110°) postures. The hinge was put back to closed afterwards.

Evidence paths are relative to `/Volumes/claude/claude-501/-Users-leoleung--claude-spares-spare-ANNAy0/1d079569-6a51-460f-a809-20d58fadf0a0/scratchpad/review/compliance/`:
- `web-guest/` and `web-member/`: website screenshots (`.jpg`) plus the visible text of each page (`.txt`)
- `app/NN-*.png`: simulator screenshots
- `expo-config-introspect.json`: the resolved Expo config

Statuses: **PASS**, **FAIL**, **RISK** (likely to draw a reviewer or regulator question), **NEEDS LEO** (a fact or decision only Leo has), and **N/A**.

---

## 1. Blockers (fix before submitting to either store)

| # | Blocker | Why it blocks |
|---|---|---|
| B1 | **The privacy policy is three sentences and some of it is untrue** (`lib/consentContent.js:73-80`). | Both stores need a policy URL that matches the app's data practices, and UK GDPR Art. 13 needs the full notice (see 3.1). It says data is "only accessible to administrators", but members see profiles, avatars and messages. It says "we never… share personal information with third parties", but data goes to Cloudflare, Expo/APNs/FCM, MXroute and ImgBB, and photos go on social media. A reviewer will compare this against the privacy label. |
| B2 | **No 18+ check anywhere.** Neither the app nor the website asks for age or confirmation (`mobile/app/register.js:46-69`, `components/AuthForm.js:73-93`; `app/03-register-step1-no-age-check.png`). | The club is 18–60, events serve alcohol, and the guidelines mention intimacy and explicit content. Apple's 18+ rating and Google's "18 and over" target audience both expect the app to keep minors out. It is also needed to stay outside the ICO Children's Code. |
| B3 | **The guidelines read as if explicit content is allowed** ("full consent is required before … sharing explicit content", `lib/consentContent.js:6`). Gallery photos, profiles, avatars and group names can't be reported, and there's no filter. | Apple 1.1.4 / 1.2 and Google's Sexual Content and UGC policies. Reviewers reject social apps that look like hook-up apps or allow explicit content between users. Apple 1.2 needs a report option on objectionable content of every kind, not only on chat messages. |
| B4 | **Generic, unused permission strings ship in the binary**: Face ID, Location Always, Microphone, Motion and Reminders all say "Allow $(PRODUCT_NAME) to access your …" (`expo-config-introspect.json`). On Android, unused `RECORD_AUDIO`, `READ_MEDIA_IMAGES/VIDEO/AUDIO`, `READ_CALENDAR` and `SYSTEM_ALERT_WINDOW` are requested. | Apple 5.1.1(ii) rejects vague purpose strings. Google Play's Photo & Video Permissions policy rejects `READ_MEDIA_IMAGES/VIDEO` in apps whose core purpose isn't broad photo access; they must use the photo picker. |
| B5 | **The production build has no chat server.** `app.config.js:102` sets `chatUrl` to `null` for the store variant, `eas.json` `production` sets no `EXPO_PUBLIC_CHAT_URL`, and prod chat isn't deployed (KB mg-chat). | App Review would find chats, DMs and announcements broken (2.1 App Completeness). The store listing and the "Get the app" page sell the chats. |
| B6 | **There's no public web page for account deletion.** The website lets you delete only after signing in (`components/profile/AccountSettings.js:98`). There's no `/delete-account` page, and `/delete-account` gives the 404-style "no night at this address" page (`web-member/member_delete_account_1280.txt`). | Google Play needs a deletion URL in the Data safety form that anyone can open, even without the app installed. |
| B7 | **Event-photo originals and avatars are copied to ImgBB**, a public image host, and the policy doesn't mention it. See N100 `/opt/Pinstripe-API/src/services/photoFiles.js:70-84` (`uploadBackupToImgBB`) and `memberPhotos.js` (avatar backup). | The galleries are sold as members-only (HANDOVER.md "gallery photos are for signed-in members only"), but anyone with an ImgBB link can open them. That's an undisclosed processor and an international transfer, and the privacy label and Data safety answers would be wrong (UK GDPR Art. 5(1)(f), 28, 44). |
| B8 | **Store setup Leo must do** (NEEDS LEO): controller identity and contact, an App Review demo account on prod, an ICO fee decision, and whether membership can reveal sexual orientation. | See 3.4. Several draft answers below depend on these. |

Everything else is in the checklist and in section 4 by priority.

---

## 2. Checklist

### 2.1 Apple App Store Review Guidelines

| Requirement | Status | Evidence | Note / fix |
|---|---|---|---|
| 1.1.4 / 1.2: not a hook-up or explicit-content app | RISK | `lib/consentContent.js:3-6`; `app/guidelines/page.js:19-21` | "intimate interactions or sharing explicit content" and "kink shaming" invite that reading. Reword (copy in 5.6). |
| 1.2: users agree to terms that forbid objectionable content and abusive users | PASS (copy fix) | `mobile/app/register.js:247-275`; `lib/validators.js:40` (all terms required, server-side) | The five terms are agreed one by one at sign-up. Add an explicit line about chats and photos (5.6). |
| 1.2: way to filter objectionable content | RISK | No automatic filter in `chat-server/src/hub.js:323-375` | Membership gate, report, block and admin removal usually satisfy reviewers for a closed club. Mention them in the review notes (5.5), and consider a simple word or image check later. |
| 1.2: report offensive content | PARTIAL / FAIL | Messages: `src/screens/ChatRoom.js:332, 359-366` (`app/07-app-dm-report-block-menu.png`). **No report on** member profiles (`app/member/[id].js`; `app/10-app-member-profile.png`), gallery photos (`app/gallery/[eventId].js`), or group names and pictures (`app/chat-info.js`). | Add "Report" to the member profile, the gallery photo viewer and chat info, saved as a `ChatReport`-like record with a target type. |
| 1.2: block abusive users | PASS | `ChatRoom.js:333, 373`; `app/member/[id].js:54-64`; server `hub.js:446-457`; `store.js:216-283, 494` (a block stops DMs both ways and stops pushes) | |
| 1.2: act on reports quickly | PASS (process) / NEEDS LEO | Admin push on every report (`hub.js:420-444`); `app/api/admin/chat-reports/[reportId]/route.js` (remove, or remove and ban) | Put a "we review reports within 24 hours" commitment in the guidelines (5.6), then make sure it happens. |
| 1.2: published contact information | PASS | `hello@manchestergents.com` in the in-app privacy text (`app/04-app-privacy.png`) and the website footer | Better: a dedicated privacy@ address (5.4). |
| 2.1: app complete, working demo account | FAIL / NEEDS LEO | B5 (no prod chat URL); no prod reviewer account | Prod chat server, `EXPO_PUBLIC_CHAT_URL` in the `production` profile, and a demo member on prod with an RSVP to a future night. |
| 2.3.1: no hidden or dev features in the store build | PASS | `app/dev-sign-in.js` is guarded by `IS_DEV_BUILD` (`src/lib/devSignIn.js`) | Check that the `production` profile leaves `APP_VARIANT` unset (it does). |
| 4.8: Sign in with Apple | N/A | Only email or Instagram handle with a password (`app/sign-in.js`, `lib/auth.js`); no third-party login | Would become required if Google or Instagram login were ever added. |
| 5.1.1(i): privacy policy link in App Store Connect and in the app | PASS (content FAIL, see B1) | Welcome screen links (`app/welcome.js:31-39`), sign-up (`register.js:269-275`), profile (`profile/index.js:324`) | The prod URL must show the new policy. Prod still runs the old `main` site. |
| 5.1.1(ii): permission strings explain the use | FAIL | Good: photos, camera, calendar, location when in use (`app/09-app-location-prompt.png`). Generic: NSFaceID, NSLocationAlways*, NSMicrophone, NSMotion, NSReminders* (`expo-config-introspect.json`; `mobile/ios/MCRGents/Info.plist`). | Fix in 4.1. iPhone Duo has a fingerprint sensor, so Face ID copy is wrong there too. |
| 5.1.1(iii): data minimisation | RISK | A face "reference photo" is required (`register.js:64`); phone is optional | Justify it in the review notes (safety at in-person events). |
| 5.1.1(iv): no forced permission grants | PASS | Location is asked only on "Share my location" (`ChatRoom.js:261-266`); push after sign-in (`app/_layout.js:30-32`) | A short explainer before the push prompt would raise opt-in, but isn't required. |
| 5.1.1(v): sign-in only when needed | PASS | Members-only club; signed-out users see the welcome screen, guidelines and privacy (`app/02-welcome-signed-out.png`) | Explain in the review notes that every feature is member data. |
| 5.1.1(v): in-app account deletion | PASS (copy FAIL) | `app/delete-account.js`; `DELETE /api/v1/me` (`app/api/v1/me/route.js:147-163`) deletes the photos and then the user, with cascades; `app/06-app-delete-account.png` | The profile line says "removes your profile **and your messages**" (`profile/index.js:323`, `components/profile/AccountSettings.js:98`), but the API and the delete screen keep messages without a name. Make the copy match (4.3). |
| 5.1.2: no tracking, no data sharing for ads | PASS | No analytics or ad SDKs in `mobile/package.json` or the website (grep for gtag, plausible, posthog, sentry, segment, fbq etc. found nothing) | Answer "No" to tracking; no ATT prompt needed. |
| Privacy label (App Store Connect) | NEEDS LEO | Draft in 5.1 | |
| Privacy manifest / required-reason APIs | PASS (improve) | `ios/MCRGents/PrivacyInfo.xcprivacy`: UserDefaults CA92.1, FileTimestamp, SystemBootTime, DiskSpace; `NSPrivacyTracking` false; `NSPrivacyCollectedDataTypes` empty | Fill in `NSPrivacyCollectedDataTypes` to match the label (`ios.privacyManifests` in `app.config.js`). Optional, but keeps the two consistent. |
| Export compliance | PASS | `ITSAppUsesNonExemptEncryption: false` (`app.config.js:36`); HTTPS only | |
| Age rating questionnaire | NEEDS LEO | Draft in 5.3 | Pick 18+. |
| Push entitlement | PASS | `aps-environment` development locally; EAS sets production for store builds | |

### 2.2 Google Play

| Requirement | Status | Evidence | Note / fix |
|---|---|---|---|
| Target API level | PASS | `targetSdk = 36`, `compileSdk = 37` (`mobile/node_modules/react-native/gradle/libs.versions.toml`) | Recheck when the August 2027 requirement is announced. |
| Photo & Video Permissions policy | FAIL | `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_MEDIA_AUDIO`, `READ_MEDIA_VISUAL_USER_SELECTED` and `READ/WRITE_EXTERNAL_STORAGE`, all from `expo-media-library` and `expo-image-picker` | Picking already goes through the system photo picker, and saving needs no read permission on API 29+. Block them (4.1). |
| Other sensitive permissions | FAIL | `RECORD_AUDIO` (image picker default), `READ_CALENDAR` (only writes; `createEventInCalendarAsync` uses an intent), `SYSTEM_ALERT_WINDOW` | Block them (4.1). |
| Location | PASS | `ACCESS_FINE/COARSE_LOCATION`, foreground only, used when a member chooses to share | Declare it in Data safety. No background location form needed. |
| Account deletion: in app | PASS | As for Apple | |
| Account deletion: web URL | FAIL | B6 | Add a public `/delete-account` page (copy in 5.7). |
| Data safety form | NEEDS LEO | Draft in 5.2 | |
| UGC policy: terms, in-app reporting, blocking, moderation | PARTIAL | As for Apple 1.2 | Same fixes. |
| Content rating (IARC) | NEEDS LEO | Draft in 5.3 | |
| Target audience | NEEDS LEO | | Choose **18 and over only** and answer "No" to "appeals to children". |
| Privacy policy URL | FAIL (content) | B1 | Also link it from the store listing. |
| Sexual content policy | RISK | Guidelines wording (B3) | Same reword. |
| Reviewer access | NEEDS LEO | | Put the demo account under App access. |

### 2.3 UK GDPR / DPA 2018

| Requirement | Status | Evidence | Note / fix |
|---|---|---|---|
| Art. 13 transparency (controller, purposes, lawful bases, recipients, transfers, retention, rights, ICO complaint) | FAIL | `lib/consentContent.js:73-80`; `web-guest/guest_privacy_1280.txt` | Full draft in 5.4. |
| Statements are accurate | FAIL | "only accessible to administrators"; "never … share with third parties"; "Event partners receive … aggregated, anonymised insights" (nothing in the code does this) | Replace with 5.4. |
| Controller identity and contact | NEEDS LEO | None published | Who is the controller (Leo personally, or a club or company)? Add the name and a postal address or registered office. |
| ICO data protection fee | NEEDS LEO | | Pay it, or record why you're exempt (the not-for-profit exemption may apply). |
| Lawful basis for core processing | PASS (document) | Membership = contract; safety, moderation and reference photo = legitimate interests | Say so in the policy. |
| Special-category data (Art. 9) | NEEDS LEO / RISK | The guidelines name homophobia and intimacy, and photos of attendees go online. RSVP "special requests" can hold dietary or health needs (`EventSignup.specialRequests`, `prisma/schema.prisma:143`). | If the club is, or is seen as, LGBTQ+, membership and published photos can reveal sexual orientation. That needs explicit consent for publishing identifiable photos, plus a DPIA. Tell members not to put health details in special requests, or treat them as health data and delete them after the night. |
| Photography: lawful basis, objection | RISK | `lib/consentContent.js:34-47` ("By attending, you acknowledge…"); the old consent switches are deprecated but the API still accepts them (`app/api/v1/me/route.js:14-17, 87-90`) | Legitimate interests is fine for atmosphere shots with an easy opt-out. For close-ups used in **promotion** on public social media, keep a per-member "don't feature me" flag the team sees at the door (the `generalPhotoConsent` column still exists) and honour Art. 21 objections by removing photos. The community term `termsPrivacy` still says "All guests will have stated their photo preferences in this form" (`lib/consentContent.js:24`), which is no longer true. |
| Data minimisation (Art. 5(1)(c)) | RISK | The original upload, with EXIF, is kept and downloadable for gallery photos (`photoFiles.js` "original (download only) is the uploaded file") | Strip EXIF/GPS from originals on ingest, or stop serving `?v=original` to members. |
| Storage limitation (Art. 5(1)(e)) | FAIL | No retention jobs anywhere (grep for purge, retention, cron found none). Soft-deleted messages keep their text (`chat-server/src/store.js:423-425`). Sign-up photos parked under `registration` are never cleaned up (`app/api/profile/photo/route.js:33-35`). Hidden gallery photos keep the original ("The original stays on the photo server", `mobile/app/(tabs)/admin/photos.js:145`). Door walk-in placeholders and reports are kept forever. | Retention schedule in 5.4 plus jobs in 4.2. |
| Erasure (Art. 17) | PARTIAL | Account deletion removes the user, RSVPs, memberships, push tokens, blocks and Pinstripe member photos (avatar, reference, chat images). Messages stay with no author (`schema.prisma:243`, `onDelete: SetNull`). Gallery uploads aren't linked to the member. Backups keep data for 14 days on the N100 and 60 on the Mac (RUNBOOK "Backups"). | Disclose the message and backup behaviour, blank the bodies of a deleted member's DMs, and handle gallery photo removal on request. |
| Access and portability (Art. 15, 20) | PASS (manual) | Email request (policy) | Fine at this size. Answer within one month. |
| Processors and DPAs (Art. 28) | NEEDS LEO | Cloudflare (Workers, Hyperdrive, DNS, tunnels), Vercel (UAT and prod until the move), Expo push, Apple APNs, Google FCM/Firebase, MXroute (SMTP), ImgBB (B7), Instagram (links only) | Accept each provider's DPA (Cloudflare, Vercel, Expo and Google publish one). ImgBB: replace it or drop it. |
| International transfers (Art. 44) | NEEDS LEO | Cloudflare and Expo are US companies; ImgBB's jurisdiction is unclear | Rely on the UK–US data bridge where the provider is certified, or on the UK IDTA/Addendum in their DPA. List them in the policy. |
| Security (Art. 32) | PASS (notes) | bcrypt with 12 rounds; signed media tokens; per-room access to chat images (`app/api/v1/chat/messages/[messageId]/image/route.js:22`); Workers rate limits | Notes: the app's sign-up allows 6-character passwords but the server needs 8 (`mobile/app/register.js:53` vs `lib/validators.js:24`), so short passwords fail with a vague error; no HSTS header seen on dev. |
| DMs private, except when reported | PASS (disclose) | Admins can't delete DMs (`hub.js:412-414`), but can read a reported DM (`app/api/v1/admin/reports/route.js:53-56`) | Say so in the policy. |
| Push content | PASS (disclose) | The DM text goes in the push body (`hub.js:360-372`) through Expo, APNs and FCM | Disclose it. Optionally add a "hide message previews" setting. |
| DPIA | NEEDS LEO | Location sharing, photos of attendees published online, possible Art. 9 inference | Write a short DPIA. Recommended before launch. |
| Records of processing | NEEDS LEO | | Keep a one-page record (5.4's table can be the base). |

### 2.4 PECR (cookies and email)

| Requirement | Status | Evidence | Note / fix |
|---|---|---|---|
| Cookies / storage need consent? | PASS | No cookies on guest pages (`curl -sI` on `/` and `/login`); NextAuth session and CSRF cookies are strictly necessary; `localStorage` keys `adminMode` and `pinstripeUploaderName` are functional (`components/AdminModeProvider.js:18`, `app/events/[slug]/photos/EventPhotosClient.js:285`); Cloudflare NEL/Report-To headers set no cookies | No banner needed. Add a short cookies paragraph to the policy (5.4). If analytics are added later, they need consent first. |
| Marketing email: consent or soft opt-in, opt-out in every message | FAIL | `lib/email.js:151-175` has no unsubscribe link and no `List-Unsubscribe` header. RSVP reminders ("Reserve your spot", `email.js:190-200`) and admin announcements (`lib/adminMessages.js`) are promotional. There's no email preference on the profile. | Add an "Emails about nights and news" switch (on by default only with a clear opt-out at sign-up; the soft opt-in fits an existing member), a footer link, a `List-Unsubscribe` header and a one-click endpoint. Service emails (password reset, welcome, RSVP confirmation) can stay. |
| Push notifications | PASS | OS opt-in; mute per chat (`hub.js:396-401`) | Announcements reach muted members (KB). Fine, but say so. |

### 2.5 Age and audience

| Requirement | Status | Evidence | Note / fix |
|---|---|---|---|
| 18+ confirmation at sign-up (app and website) | FAIL | None (B2) | Add an "I'm 18 or over" switch (copy in 5.6), checked server-side in `registerSchema` and stored as `ageConfirmedAt`. Also show "18+" on the welcome screen and the store listing. |
| Age range 18–60 | NEEDS LEO | Brief only; not stated in the app | An association may restrict membership by age and sex under Equality Act 2010 Sch. 16. If the 60 limit is real, publish it in the membership terms; if not, drop it. |
| Children's Code (AADC) | PASS once B2 is fixed | | With an 18+ gate and an 18+ store rating, the service isn't "likely to be accessed by children". |

### 2.6 Third parties found

| Service | Role | Data | Disclosed? |
|---|---|---|---|
| Cloudflare (Workers, Hyperdrive, DNS, tunnels for chat) | Hosting, network | All website and API traffic, IP addresses | No |
| Vercel | Hosts UAT and prod until the Workers move | Same | No |
| PinstripeHQ DB on the N100 (UK, Leo's server) | Database | Everything | ("stored securely") |
| Pinstripe-API on the N100 | Photo storage | Reference photos, avatars, chat images, galleries | No |
| **ImgBB** | Backup copies of avatars and gallery photos, at public URLs | Photos | **No** (B7) |
| Expo push service, Apple APNs, Google FCM/Firebase | Push | Push token, message previews | No |
| MXroute (SMTP) | Email | Email address, name, message | No |
| Instagram | Links out, and the handle shown on profiles | Handle | Partly |
| Google Maps / Apple Maps | Opening a shared location or a venue | Coordinates (on the user's device) | No |
| Apple and Google geocoders | Reverse geocoding before a location is shared (`ChatRoom.js:271`) | Coordinates, on the device | No |

Nothing else (analytics, crash reporting, ads, A/B testing) was found.

---

## 3. Notes behind the findings

### 3.1 What the policy has to cover (UK GDPR Art. 13)

- Who the controller is, and how to contact them.
- Each purpose with its lawful basis.
- Categories of data, including the reference photo, location shares, chat content and RSVP notes.
- Who sees what: members, admins, the photographer, and the public for promotional photos.
- Processors and transfers.
- Retention.
- Each right, plus the right to complain to the ICO.
- That providing data is a condition of membership.
- No automated decisions.
- Cookies.

### 3.2 Account deletion: what really happens

- **Deleted:** User row; cascades to RSVPs, chat memberships, push tokens, blocks, reports they made, and notifications. Pinstripe member photos (avatar, reference, and chat images, because those are stored under the member) are deleted from disk and from ImgBB.
- **Kept:**
  - Chat messages, with `userId` set to null and the text intact. Image messages lose their picture because the photo is gone.
  - Gallery photos they uploaded (not linked to the member).
  - Reports about their messages.
  - Backups for up to 60 days.
- **Copy today:**
  - App delete screen: "Messages you've sent stay in chats without your name". Matches the code.
  - App profile and website profile: "removes your profile and your messages". Doesn't match, so fix it.

### 3.3 What the reviewer sees before signing in

The app opens on the welcome screen: hero photo, Join, Sign in, Community guidelines and Privacy. There's no browsing, which is reasonable for a members-only club. Sign-up has five steps (about you, staying in touch, reference photo, profile photo, guidelines and photography notice), creates the account straight away with no admin approval, and signs the member in. Reviewers can therefore sign up themselves, but they'd create a real prod member and get a real welcome email, so give them a demo account.

### 3.4 Decisions for Leo

1. **Controller.** Who is legally "Manchester Gents" (you as a sole trader, an unincorporated club, or a company)? It goes at the top of the policy and on the ICO fee.
2. **ICO fee.** Pay the tier 1 fee (£52 a year at the time of writing; check), or record the exemption.
3. **Audience.** Is the club LGBTQ+ (or would members reasonably assume membership signals that)? If yes, treat membership and identifiable photos as special-category data: explicit consent for promotional photos, and a DPIA.
4. **Photos.** Keep the photography notice, and also keep a per-member "please don't feature me" flag (the team sees it at the door). Original EXIF: strip it?
5. **ImgBB.** Drop the backup, or move it to private storage you control (for example Cloudflare R2 or Backblaze B2 with private buckets).
6. **Retention.** Accept or edit the schedule in 5.4.
7. **Age.** Confirm that 18+ is the only rule, and whether 60 is a real limit.
8. **Store accounts.** Create a demo member on prod with an RSVP to a future night. Restore the ASC and Play keys `eas.json` points at (UAT-TODO.md:21). Confirm that the EAS `ios.image: "latest"` image builds with an Xcode that has the iOS 27.1+ SDK (section 6).
9. **Privacy inbox.** Does hello@manchestergents.com reach a person who'll answer within a month? Consider a privacy@ alias.

---

## 4. Fixes by priority

### P0: before submitting to either store

1. **Permissions (B4)** in `mobile/app.config.js`. Plugin options:
   - `['expo-image-picker', { photosPermission: '…', cameraPermission: '…', microphonePermission: false }]`
   - `['expo-location', { locationWhenInUsePermission: 'Share where you are with a member you’re messaging.', locationAlwaysAndWhenInUsePermission: false, locationAlwaysPermission: false, isIosBackgroundLocationEnabled: false, isAndroidBackgroundLocationEnabled: false }]`
   - `['expo-calendar', { calendarPermission: 'Add Manchester Gents events to your calendar.', remindersPermission: false }]`. `createEventInCalendarAsync` uses the system sheet. If the plugin still adds `NSCalendarsFullAccessUsageDescription`, keep the good string there.
   - `['expo-secure-store', { faceIDPermission: false }]` (Face ID isn't used: grep found no `requireAuthentication` or LocalAuthentication).
   - Find which plugin adds `NSMotionUsageDescription` (check `expo-config-introspect.json` after each change) and turn it off.
   - Android: `android: { blockedPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.READ_MEDIA_IMAGES', 'android.permission.READ_MEDIA_VIDEO', 'android.permission.READ_MEDIA_AUDIO', 'android.permission.READ_MEDIA_VISUAL_USER_SELECTED', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.READ_CALENDAR', 'android.permission.WRITE_CALENDAR', 'android.permission.SYSTEM_ALERT_WINDOW'] }`. Then test "Save photos" (`src/lib/gallery.js:103` calls `MediaLibrary.requestPermissionsAsync(true)`, which is write-only) on Android 10+ and 14+, and "Add to calendar".
   - Check with `npx expo config --type introspect` that only these remain:
     - iOS: NSPhotoLibraryUsageDescription, NSPhotoLibraryAddUsageDescription, NSCameraUsageDescription, NSLocationWhenInUseUsageDescription, and the calendar string(s).
     - Android: INTERNET, VIBRATE, POST_NOTIFICATIONS, CAMERA (if the picker needs it), ACCESS_FINE/COARSE_LOCATION.
2. **Age gate (B2).**
   - App: a sixth toggle on the Guidelines step of `mobile/app/register.js`.
   - Website: the same on the Community terms step of `components/AuthForm.js`.
   - Server: add `ageConfirmed: z.literal(true)` to `registerSchema` (`lib/validators.js`) and save `ageConfirmedAt` (new column). Copy in 5.6.
   - Existing members: ask once through the `whats-new` prompt.
3. **Guidelines rewording and UGC (B3).** Replace the "Consent culture" text (`lib/consentContent.js:3-7`, `app/guidelines/page.js:19-21`) with the copy in 5.6. Add:
   - "Report" on the member profile (`app/member/[id].js`, website `app/members/[id]`).
   - "Report" on the gallery photo viewer (`app/gallery/[eventId].js`, website `EventPhotosClient.js`).
   - "Report" in chat info for groups (`app/chat-info.js`).
   - A report reason picker (today it's always "Reported from app", `ChatRoom.js:366`).
   - Store the target type (message, member, photo, room) in the reports table, and show it in the admin reports screens.
4. **Privacy policy (B1).** Replace `privacyPolicy` in `lib/consentContent.js` with the 5.4 text. The `/privacy` page (`app/privacy/page.js` HEADINGS) and the app (`/api/v1/content`, `app/info/[page].js`) render it. Give the page a "Last updated" date and publish it on the prod domain before submitting. Put the same URL in both store listings.
5. **Public deletion page (B6).** Add `app/delete-account/page.js`, public, with the 5.7 copy. It should link to sign in and then Profile → Delete your account, and offer email deletion for people who can't sign in. Put `https://manchestergents.com/delete-account` in Play Console.
6. **Prod chat (B5).** Deploy prod `chat` on the N100 per the KB, and set `EXPO_PUBLIC_CHAT_URL=wss://chat.manchestergents.com/ws` in the `production` profile in `eas.json` (or default `chatUrl` for the store variant in `app.config.js:102`).
7. **ImgBB (B7).** Turn off `queueImgBBBackup` and the avatar backup in Pinstripe-API (its own repo and branch, so Leo's call). Delete the existing ImgBB copies using the stored `deleteUrl`s, or disclose ImgBB as a processor if you keep it.
8. **Fix the deletion copy** in `mobile/app/(tabs)/profile/index.js:323` and `components/profile/AccountSettings.js:98`: "This removes your profile, RSVPs and photos. Messages you've sent stay in chats without your name. It can't be undone."

### P1: before launch, or soon after

1. **Email opt-out (PECR).**
   - `User.emailNews` (default true) with a switch on both profile screens.
   - A footer in `sendMemberEmail` (`lib/email.js:151`) with a signed one-click unsubscribe link (`/api/email/unsubscribe?t=<signed>`) and `List-Unsubscribe` / `List-Unsubscribe-Post` headers.
   - Filter recipients in `lib/adminMessages.js` and `app/api/admin/rsvp-reminders/send/route.js`.
   - Mention the opt-out at sign-up: "We'll email you about nights. You can turn this off any time."
2. **Retention jobs.** A Workers cron or a chat-server interval:
   - Delete Pinstripe photos parked under `registration` after 24 hours.
   - Blank the `body`, `imageUrl` and `location` of soft-deleted messages after 30 days, unless an open report exists.
   - Delete door placeholders (`isPlaceholder`) and RSVP `specialRequests` 30 days after the night.
   - Delete resolved reports after 12 months.
   - Delete `PushToken` rows that Expo reports as `DeviceNotRegistered` (check `lib/expoPush.js`).
3. **Hidden photos.** When an admin hides a gallery photo at someone's request, offer "Delete for good". The original currently stays (`admin/photos.js:145`).
4. **Photo-preference flag.** Keep one "Please don't feature me in close-ups or promo" switch on the profile, which the existing `generalPhotoConsent` column can hold. Show it on the door list and the admin member page. Fix the stale `termsPrivacy` wording (`lib/consentContent.js:24`, 5.6).
5. **EXIF.** Strip metadata from gallery originals on ingest in Pinstripe-API, or serve only renditions to members.
6. **Password rule.** Make the app's check `>= 8` (`mobile/app/register.js:53`) to match the server.
7. **DM privacy.** Disclose that reported DMs are shown to admins. On account deletion, blank the bodies of the member's DMs.
8. **Fill in `NSPrivacyCollectedDataTypes`** via `ios.privacyManifests` so it matches 5.1.

### P2: hygiene

- Add HSTS on the Workers (`Strict-Transport-Security: max-age=31536000; includeSubDomains`) once every subdomain is HTTPS-only.
- Optional "Hide message previews in notifications" setting.
- A short DPIA and a record of processing (Leo).
- Move the delete-account entry from inline link text to a row or button. It's easy to miss, and it's hard to tap: the simulator tap landed on "Sign out" above it twice (`app/01-profile-account-section.png`).

---

## 5. Drafts for Leo

### 5.1 App Store privacy label ("App Privacy" in App Store Connect)

- **Does the app collect data?** Yes.
- **Tracking:** No. No data is used to track users, there are no SDKs from data brokers, and no ATT prompt is needed.
- **Data Linked to You** (every type is linked to the member's account; none is used for tracking):

| Category / type | Collected | Purposes |
|---|---|---|
| Contact Info: Name | Yes | App Functionality |
| Contact Info: Email Address | Yes | App Functionality; Developer's Advertising or Marketing (news and RSVP reminder emails) |
| Contact Info: Phone Number | Yes (optional) | App Functionality |
| Contact Info: Other User Contact Info (Instagram handle, "how to reach you") | Yes | App Functionality |
| User Content: Photos or Videos (reference photo, avatar, chat photos, gallery uploads) | Yes | App Functionality |
| User Content: Emails or Text Messages (in-app chat and DMs) | Yes | App Functionality |
| User Content: Other User Content (bio, RSVP notes, reports) | Yes | App Functionality |
| Location: Precise Location (only when the member shares it in a DM) | Yes | App Functionality |
| Identifiers: User ID | Yes | App Functionality |

- **Not collected:** Health & Fitness (unless RSVP notes are treated as health data; the advice is to tell members not to put health details there), Financial Info, Contacts, Browsing History, Search History, Purchases, Usage Data, Diagnostics, Sensitive Info, Device ID, Other Data.
- If crash reporting or analytics (Sentry, EAS Observe) are added later, update Diagnostics and Usage Data.

### 5.2 Google Play Data safety

- **Collects data:** Yes. **Shares data:** No. Processors, and transfers the user starts (DMs, location shares), don't count as sharing.
- **Encrypted in transit:** Yes.
- **Users can request deletion:** Yes: in the app (Profile → Delete your account) and at `https://manchestergents.com/delete-account`.
- **Independent security review:** No.
- **Data collected:**

| Data type | Required or optional | Purposes | Ephemeral |
|---|---|---|---|
| Personal info: Name | Required | App functionality, Account management | No |
| Personal info: Email address | Required | App functionality, Account management, Developer communications | No |
| Personal info: Phone number | Optional | App functionality | No |
| Personal info: Other info (Instagram handle, contact method) | Required (one or the other) | App functionality, Account management | No |
| Personal info: User IDs | Required | App functionality, Account management | No |
| Photos and videos: Photos | Required (reference photo) | App functionality | No |
| Messages: Other in-app messages | Optional | App functionality | No |
| Location: Precise location | Optional | App functionality | No |
| App activity: Other user-generated content (bio, RSVP notes, reports) | Optional | App functionality | No |
| App activity: Other actions (RSVPs, door check-ins) | Required | App functionality | No |
| Device or other IDs (push token) | Optional | App functionality | No |

- **Not collected:** financial, health, contacts, calendar (only written, through the system sheet), audio, files, web history, app info and performance, installed apps.

### 5.3 Age rating

**Apple** (the age rating questionnaire in App Store Connect):

| Question | Answer |
|---|---|
| Parental controls | No |
| Age assurance | No (self-declared 18+ only) |
| Unrestricted web access | No |
| User-generated content | Yes |
| Messaging and chat | Yes |
| Advertising | No |
| Alcohol, tobacco or drug use or references | Infrequent / mild (drinks socials) |
| Mature or suggestive themes | None, after the 5.6 rewording (otherwise Infrequent) |
| Sexual content or nudity / graphic sexual content | None |
| Profanity or crude humour | Infrequent (user content) |
| Cartoon / realistic violence, horror, guns | None |
| Medical or treatment information | None |
| Gambling, simulated gambling, contests | No |

Then set the age rating to **18+** (choose a higher rating than calculated), because membership is 18+.

**Google Play** (IARC content rating):
- Category: Social or Communication (or "All other app types").
- Violence, sexuality, language, controlled substances: No, except "references to alcohol: Yes" (no glamorising).
- Users interact or exchange content: Yes. Shares user location with other users: Yes. Digital purchases: No.
- **Target audience and content:** 18 and over only. Appeals to children: No. Ads: No.

### 5.4 Privacy policy (replacement text)

Fill in the `[brackets]`. Plain English, matching the site's voice. Suggested headings for `app/privacy/page.js`: Who we are · What we keep and why · Who can see it · Photos at our nights · Chats and messages · Who helps us run things · How long we keep it · Your rights · Cookies · Changes.

> **Who we are.** Manchester Gents is a suit-and-drinks social club for men aged 18 and over, run by [controller name] ([address / registered office]). We decide how your information is used, so we're its "controller" under UK data protection law. Questions or requests: [privacy@manchestergents.com]. We'll reply within one month.
>
> **What we keep and why.**
> - *Your account:* name, the name you'd like shown, email, password (encrypted), Instagram username or how to reach you, and phone number if you add it. We need these to run your membership (our contract with you).
> - *Your reference photo:* a clear photo, so the team can recognise you at the door and look into any concern about photos or behaviour. Only organisers see it. We keep it to keep nights safe (our legitimate interests).
> - *Your profile:* your public photo and bio, shown to other members.
> - *Nights:* your RSVPs, waitlist place, door check-ins and any note you add to an RSVP. Please don't put health details in notes. If you mention dietary needs, we use them only for that night and delete them afterwards.
> - *Chats:* messages, photos and locations you send in event chats, the community chat, groups and direct messages.
> - *Reports and blocks:* who reported or blocked whom, and why, so we can keep the community safe (legitimate interests).
> - *Emails and notifications:* we email you about your account and the nights you've booked (contract). We also send news and RSVP reminders, which you can turn off in your profile or with the link in every email. Push notifications only arrive if you allow them on your phone.
> - *Your age:* you confirm you're 18 or over when you join.
>
> **Who can see it.** Other members see your shown name, profile photo, bio, Instagram username, the nights you're going to, and what you post in chats you share with them. Organisers (admins) also see your contact details, reference photo and RSVP notes, and run the door list. Direct messages are private: organisers don't read them, unless a member reports a message, in which case the team sees that message to deal with the report.
>
> **Photos at our nights.** Our photographer takes photos and video at nights. We put them in the members-only gallery and may use some on our website, social media and promotion for future nights (legitimate interests). If you'd rather not be in close-ups or promotional photos, switch on "Don't feature me" in your profile or tell the team on the night. If you ask us to take down a photo of you, we will. Members can also add photos to a night's gallery. Please ask people before sharing photos of them.
>
> **Location.** The app only uses your location when you choose "Share my location" in a direct message. It's sent as a message to that member and kept with the chat. We never track your location in the background.
>
> **Who helps us run things.** We don't sell your information or use it for advertising, and we don't use analytics or tracking tools. These services handle data for us, only to run the club:
> - Cloudflare (website hosting and network; USA/global)
> - [Vercel (website hosting until [month year]; USA)]
> - our own server in the UK (database and photo storage)
> - Expo, Apple and Google (delivering push notifications, which can include a message preview; USA)
> - MXroute (email delivery; [country])
>
> Where data leaves the UK, we rely on the UK–US data bridge or the UK International Data Transfer Addendum in the provider's terms. We share information with the police or other authorities only when the law requires it, or to protect someone's safety.
>
> **How long we keep it.**
>
> | What | How long |
> |---|---|
> | Your account, profile and reference photo | Until you delete your account, or after 2 years with no sign-in or RSVP (we'll email you first) |
> | RSVP notes and door walk-in names | 30 days after the night |
> | Chat messages | While the chat exists. Messages you delete are erased within 30 days unless they're part of an open report. |
> | Reports | 12 months after they're resolved |
> | Event photos | Kept as the club's archive; removed on request |
> | Backups | Up to 60 days, then overwritten |
>
> When you delete your account we delete your profile, RSVPs, photos and push registrations straight away. Messages you sent in group chats stay, without your name; messages in your direct messages are erased.
>
> **Your rights.** You can ask for a copy of your information, ask us to correct it, delete it, restrict it or object to how we use it (for example, to remove a photo of you), and ask for it in a portable format. You can delete your account any time in the app (Profile → Delete your account) or at manchestergents.com/delete-account. If you're unhappy with how we've handled your information, please tell us first. You can also complain to the Information Commissioner's Office (ico.org.uk, 0303 123 1113).
>
> **Cookies.** The website uses only the cookies it needs to keep you signed in and secure, plus a setting saved on your own device. There are no analytics or advertising cookies, so there's nothing to accept.
>
> **Changes.** If we change this policy in a way that matters, we'll tell members by email or in the app. Last updated: [date].

Notes for Leo:
- "Direct messages … erased" on deletion and the retention periods need the P0/P1 code changes before this text is true.
- Until then, say what happens today: messages stay without a name, and there are no retention jobs.
- Add ImgBB to the list if you keep it.

### 5.5 App Review notes (App Store Connect → App Review Information)

> MCR Gents is the members' app for Manchester Gents, a monthly suit-and-drinks social club for men aged 18+ in Manchester. Every feature (RSVPs, the guest list, event photo galleries and chats) is for signed-in members only, so the app opens on a welcome screen with sign-in and sign-up.
>
> Demo account: [email] / [password]. It has an RSVP to a future night, so the event chat and guest list are visible.
>
> Sign-up asks for a private "reference photo" that only the club's organisers see. It's used to recognise members at the door of in-person events and to handle safety reports. It's never shown to other members.
>
> Safety:
> - Every member agrees to community guidelines (no harassment, hate or explicit content) and confirms they're 18+.
> - Any message, profile or photo can be reported. Long-press a message, or use "Report" on a profile or photo.
> - Members can block anyone; that hides their messages and stops direct messages both ways.
> - Organisers get a push for every report, review them within 24 hours, and can remove content and ban members from chat.
>
> Location is used only when a member taps "Share my location" in a direct message. Calendar uses the system "Add event" sheet. Account deletion is in Profile → Delete your account.

For Google Play: put the same account under **App access**.

### 5.6 Copy changes (sign-up and guidelines)

1. **Replace "Consent culture"** (`termsConsentCulture`):
   - Title: **Respect and consent**
   - Description: "I'll treat every member with respect, take no for an answer, and keep the chats and galleries free of sexual or explicit content."
2. **Fix "Respect for privacy"** (`termsPrivacy`): "I won't share photos or videos of other members without asking them first, and I'll take one down if I'm asked."
3. **New, required: "18 or over".** "I'm 18 or over. Manchester Gents nights and this app are for adults only."
4. **Guidelines page, "In the chats" section:**

   > The same rules apply in every chat, profile and photo. No sexual or explicit content, no harassment, no hate. If something crosses a line, tap **Report** on the message, profile or photo. The team gets an alert straight away and reviews every report within 24 hours. We remove anything that breaks these rules, and anyone who breaks them can lose chat access or their membership. You can also block a member at any time.

5. **Photography notice**, add a paragraph: "Prefer not to be in close-ups or promotional photos? Switch on 'Don't feature me' in your profile, or tell the team on the night. Ask us to take down any photo of you and we will."
6. **Sign-up email line:** "We'll email you about your nights and club news. Turn it off any time in your profile."
7. **Push pre-prompt** (optional, before the system prompt): "Turn on notifications to hear about new messages, your RSVPs and nights you might like."

### 5.7 The `/delete-account` web page

> **Delete your Manchester Gents account**
>
> You can delete your account, in the MCR Gents app or on this website, at any time.
>
> - **In the app:** Profile → scroll to the bottom → Delete your account, then enter your password.
> - **On the website:** sign in, open your profile, and choose Delete your account.
> - **Can't sign in?** Email [privacy@manchestergents.com] from the address you joined with, and we'll delete it within 30 days.
>
> **What's deleted:** your profile, contact details, reference and profile photos, RSVPs, chat memberships and notification registrations, straight away.
>
> **What's kept:** messages you sent in group chats stay, without your name. Photos you added to a night's gallery stay in the club archive unless you ask us to remove them. Backups are overwritten within 60 days.

---

## 6. iPhone Duo

Checked with the `iphone-duo` skill as an audit (no code changed), on 2026-12-01.

**Toolchain:**
- Local: Xcode 27.2 (27B52), iOS 27.2 simulator SDK and runtime `iOS-27-2-iPhone19-4`; simulator "MG Review Duo 2"; app `com.manchestergents.app.dev` (Release build, linked locally).
- Store builds: made on EAS with `ios.image: "latest"` (`eas.json:10`). The skill's reference snapshot (2026-09-30) says Duo SDK support started in Xcode 27.1, and the iOS 27.1 SDK is what gives edge-to-edge layout and vertical bars. **NEEDS LEO:** check the EAS build log for the Xcode version. A binary built with an older SDK runs in the reduced-size compatibility mode, and JavaScript updates can't change that.

**Store-readiness keys** (`mobile/ios/MCRGents/Info.plist`):

| Key | Value | Status | Why |
|---|---|---|---|
| Scene lifecycle | `UIApplicationSceneManifest` with `SceneDelegate` | PASS | The iOS 27 SDK needs it, or the app won't launch |
| Launch screen | `UILaunchStoryboardName` SplashScreen | PASS | App Store submissions built with iOS 27 need one |
| `UIRequiresFullScreen` | false | PASS | No compatibility-mode resizing |
| Orientations | All four | PASS | Resizable |
| `UIApplicationSupportsMultipleScenes` | false | N/A | Multiwindow is optional |

**What was observed:**

| Posture | Screen | Result | Evidence |
|---|---|---|---|
| Closed (outer, 466×678 pt) | Welcome, sign-up, privacy, delete account, DM report/block, location prompt, member profile | Fits; vertical tab bar on the trailing edge | `app/00`–`10` |
| Open (inner, 951×669 pt, landscape) | Home (admin) | **Defect:** the "1 going" line of the night cover's aside sits under the vertical tab bar and is clipped ("1 g…") | `app/11-duo-open-home.png` |
| Open | Delete-account sheet | Centred sheet, horizontal header, usable | `app/12-duo-open-delete-account.png` |
| Half-open at 110° | Delete-account sheet | The system moved the sheet to the leading half, clear of the fold | `app/13-duo-halfopen-110-delete-account.png` |
| Restored | | Hinge set back to closed (0°); app relaunched to its home screen, signed in as the e2e admin as before | |

**Fixes:**
1. **Night cover aside under the vertical tab bar** (`mobile/src/components/night/NightCover.js`, used by `app/(tabs)/home/index.js`). Home sets `disableAutomaticContentInsets` so the cover runs under the bar (KB note). The cover's foreground content, including the faces/"going" aside, must still respect the trailing safe-area inset. Pad the aside with `useSafeAreaInsets().right` (or put it inside a `SafeAreaView edges={['right']}`) and keep only the background artwork full-bleed. Check it in open landscape, open portrait, and closed.
2. **Face ID string** (covered in P0 item 1). iPhone Duo uses a side-button fingerprint sensor, so "Face ID" copy is wrong there as well as unused.
3. **Store screenshots.** If the listing shows Duo screenshots, take them after fix 1.

**Not verified:**
- The full matrix (Split View, rotation during text entry, the gallery and chat split view through fold transitions). Out of scope for this compliance round.
- VoiceOver on Duo (Xcode's Device Hub has known accessibility tooling limits).
- Hardware behaviour.
- **Simulator tooling note:** the simulator control tool's screenshots lagged behind the screen during this session. `xcrun simctl io <udid> screenshot --display=1` gave the live outer display while closed, and the tool's screenshots were accurate after a posture change.

---

## 7. Evidence index

| File | Shows |
|---|---|
| `web-guest/guest_privacy_{1280,390}.jpg/.txt` | The three-paragraph privacy page |
| `web-guest/guest_register_1280.jpg/.txt` | Website sign-up step 1: no age question, no privacy link on the form |
| `web-guest/guest_guidelines_*.jpg`, `guest_photo_notice_*.jpg` | Guidelines and photography notice |
| `web-guest/guest_get_the_app_1280.txt` | Beta / store copy |
| `web-member/member_profile_1280.txt` | "removes your profile and your messages" copy |
| `web-member/member_delete_account_1280.txt` | No public `/delete-account` page |
| `app/00-home-admin.png` | App home, signed in |
| `app/01-profile-account-section.png` | Profile: sign out, delete link, privacy link |
| `app/02-welcome-signed-out.png` | Signed-out landing |
| `app/03-register-step1-no-age-check.png` | App sign-up step 1, no age check |
| `app/04-app-privacy.png`, `05-app-guidelines.png` | In-app policy screens |
| `app/06-app-delete-account.png` | In-app deletion |
| `app/07-app-dm-report-block-menu.png` | Report / block on a message |
| `app/08-app-dm-attach-menu.png`, `09-app-location-prompt.png` | Location only on demand, with a clear purpose string |
| `app/10-app-member-profile.png` | Profile has Block, no Report |
| `app/11-13-duo-*.png` | Duo postures |
| `expo-config-introspect.json` | Resolved Info.plist strings and Android permissions |
