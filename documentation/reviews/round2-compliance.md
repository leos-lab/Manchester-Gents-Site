# Round 2 review: compliance (App Store, Google Play, UK GDPR / PECR)

Reviewed 2026-12-01 on branch `dev` at `b583fb0`, against round 1 (`documentation/reviews/round1-compliance.md`, written at `f5bd55a`). Read-only: no code changed, nothing committed or deployed, no accounts created, no emails sent. Prod (manchestergents.com) was not touched.

What was checked:
- **Code and config:** the diffs `f5bd55a..b583fb0` for `lib/consentContent.js`, `app/privacy`, `app/guidelines`, `app/delete-account`, `lib/validators.js`, `app/api/register`, `components/AuthForm.js`, `mobile/app/register.js`, `lib/email.js`, `lib/unsubscribe.js`, `app/api/email/unsubscribe`, `lib/adminMessages.js`, the reminder and announcement routes, `app/api/v1/reports`, `app/api/v1/admin/content-reports`, the app report sheet (`mobile/app/report.js`), change password, the deletion copy, `middleware.js`, `prisma/schema.prisma` and the migration `20261201150000_age_email_reports`.
- **Store config:** `npx expo config --type introspect` for the store variant (`APP_VARIANT` unset), and the local prebuild `mobile/ios/MCRGents/Info.plist` and `PrivacyInfo.xcprivacy` (prebuilt 2026-12-01 01:05).
- **Pinstripe-API on the N100**, read-only: whether the ImgBB backup and EXIF handling changed.
- **Website:** https://dev.manchestergents.com as guest (1280 and 390 px) and member (1280 px), plus `curl` status checks of the public pages and the unsubscribe endpoint.
- **App:** see section 6.

Evidence is in `/Volumes/claude/claude-501/-Users-leoleung--claude-spares-spare-ANNAy0/1d079569-6a51-460f-a809-20d58fadf0a0/scratchpad/review2/compliance/`:
- `web-guest/`, `web-member/`: screenshots (`.jpg`) and visible text (`.txt`)
- `expo-config-introspect.json`: the resolved store config
- `app/`: simulator screenshots (section 6)

Statuses: **FIXED**, **PARTIAL** (the main fix is in, something still stops it passing), **OPEN** (not changed), **NEEDS LEO**, **NEW** (found in this round).

---

## 1. Round 1 blockers

| # | Round 1 blocker | Status | Evidence | What's left |
|---|---|---|---|---|
| B1 | Privacy policy thin and untrue | **PARTIAL** | A full Art. 13 policy now lives in `lib/consentContent.js:81-237` and is rendered on `/privacy` (headings, list, retention table, "Last updated 1 December 2026") and in the app via `/api/v1/content`. The old untrue claims ("only accessible to administrators", "never share with third parties", "event partners") are gone. Sign-up links it in the app (`mobile/app/register.js:307`); the website footer links Privacy and Delete account on every page. | 1. Placeholders still show publicly: `[controller name] ([address / registered office])` (`:88`), `[Vercel … [month year]]` (`:159`), `MXroute ([country])` (`:162`). Leo must fill them (B8). 2. **The policy now promises things the code doesn't do** (NEW-1): retention periods, deleting RSVP notes after the night, erasing deleted messages, deleting inactive accounts. 3. **ImgBB is still used and isn't listed** (B7). 4. `privacy@manchestergents.com` must be a real mailbox that someone reads (NEEDS LEO). |
| B2 | No 18+ check | **FIXED** | Server: `ageConfirmed: z.literal(true)` (`lib/validators.js:44-46`), stored as `ageConfirmedAt` (`app/api/register/route.js:128`; column in the migration). Website: "18 or over" card on the Community terms step (`components/AuthForm.js:573-585`). App: required "18 or over" switch; Join stays disabled until it's on (`mobile/app/register.js:44, 123, 280-283`). | P1: existing members (joined before 2026-12) were never asked (`ageConfirmedAt` is null for them; nothing prompts). P2: no "18+" on the app welcome screen or the website home / Get the app pages, which helps the store reviewer and the Children's Code position. |
| B3 | Guidelines read as allowing explicit content; reports only on messages | **FIXED** (one wording risk) | "Respect and consent" replaces "Consent culture" (`lib/consentContent.js:3-7`; `app/guidelines/page.js:19-21`). New "In the chats" section with the 24-hour review promise (`app/guidelines/page.js:39-41`). Report everywhere in the app: member profile (`mobile/app/member/[id].js:169-172`), gallery photo (`mobile/app/photos.js:50, 108, 159`), group (`mobile/app/chat-info.js:211`), someone in a group (`:216-217`), message (`mobile/src/screens/ChatRoom.js:316`). One report sheet with six reasons and a note (`mobile/app/report.js`, `mobile/src/lib/report.js`). Website: member page (`app/members/[id]/page.js:170-173`) and photo viewer (`app/events/[slug]/photos/EventPhotosClient.js:203`). Server: `POST /api/v1/reports` stores `ContentReport` (kind MEMBER/PHOTO/ROOM), pushes the admins (`app/api/v1/reports/route.js:47-51`), and both admin screens list them (`mobile/app/(tabs)/admin/reports.js:78`, `components/admin/ContentReports.js`). | RISK (low): "kink shaming" is still in the Safe space term (`lib/consentContent.js:12`) and on the guidelines page (`app/guidelines/page.js:26`). It's an anti-discrimination line, but it's the one phrase a reviewer could read as a hook-up signal. Suggested: "Discrimination, harassment, shaming anyone for who they are, or hurtful criticism…". Minor: the website chat still reports a message with the fixed reason "Reported from website" (`components/chat/ChatApp.js:871`), not the six reasons. |
| B4 | Generic, unused permission strings; Play-restricted Android permissions | **FIXED** in config | Introspect (store variant) gives only: NSPhotoLibraryUsageDescription, NSPhotoLibraryAddUsageDescription, NSCameraUsageDescription, NSLocationWhenInUseUsageDescription, and the three calendar strings, all specific. Face ID, Location Always, Microphone, Motion, Reminders and the full-accuracy dictionary are gone (`mobile/app.config.js:112, 135-160`). Android requests only INTERNET, VIBRATE, ACCESS_FINE/COARSE_LOCATION; the ten unused permissions are `tools:node="remove"` (`app.config.js:92-103`). The local prebuild `Info.plist` matches. | `NSCalendarsFullAccessUsageDescription` is still added by `expo-calendar` (with the good string). That's acceptable. NEW-5: blocking `WRITE_EXTERNAL_STORAGE` breaks "Save photo" on Android 7-9 (minSdk is 24). See section 6 for the installed build. |
| B5 | Store build has no chat server | **OPEN** | `mobile/app.config.js:173` still gives `chatUrl: null` for the store variant; `eas.json` `production` sets no `EXPO_PUBLIC_CHAT_URL` and no `environment`. Prod chat isn't deployed (KB mg-chat). | Deploy prod chat, then set `EXPO_PUBLIC_CHAT_URL=wss://chat.manchestergents.com/ws` in the `production` profile (or default it in `app.config.js:173`). Without it, chats, DMs, message reports and blocking are broken for App Review (2.1), and Apple 1.2 needs message reporting to work. Not checked: whether an EAS "production" environment variable already sets it (`eas env:list --environment production`). |
| B6 | No public account-deletion page | **FIXED** (copy tweaks) | `app/delete-account/page.js` is public (`curl` 200 signed out; allowed in `middleware.js:174-175`), linked from the footer and `/privacy`. It covers how (app, website, email if you can't sign in), what's deleted and what's kept (`web-guest/guest_delete_account_390.jpg`). | 1. NEW-2: it says "Messages you sent **in group chats** stay" (`:75`), which suggests DMs are erased. They aren't: `DELETE /api/v1/me` keeps every message without an author (`app/api/v1/me/route.js:151-170`). 2. Google Play asks that the page names the app or developer as shown on the listing: say "the MCR Gents app" once. 3. NEW-3: on prod, the coming-soon gate would redirect it. |
| B7 | Gallery originals and avatars copied to ImgBB (public) | **OPEN** | N100 `/opt/Pinstripe-API` unchanged since 2026-11-06 (`7e79d77`): `queueImgBBBackup` and `uploadBackupToImgBB` are still in `src/services/photoFiles.js:70-94`, and `IMGBB_API_KEY` is set in `.env`. The provider's own comment says deleting through ImgBB's delete URL "is unreliable" (`src/services/providers/imgbb.js:10`), so account deletion may leave copies there. | Leo's call (Pinstripe-API is its own repo and branch): turn the backup off and delete the existing copies, or list ImgBB in the policy as a processor with its country, and stop saying "photos … deleted straight away" on the deletion page. Until then, the policy and the deletion page are inaccurate. |
| B8 | Store setup and decisions for Leo | **OPEN / NEEDS LEO** | Nothing in the repo can settle these. | See section 3. |

### Other round 1 items

| Round 1 item | Status | Evidence / what's left |
|---|---|---|
| Deletion copy said "and your messages" | **FIXED** | One sentence everywhere: "This removes your profile, your places at nights and your photos. Messages you've sent stay in chats without your name. It can't be undone." (`mobile/app/(tabs)/profile/index.js:360`, `components/profile/AccountSettings.js:49-50`, `mobile/app/delete-account.js:39`). Matches the API. |
| Delete account hard to find or tap | **FIXED** | Now its own row, "Leaving the club?" → "Delete your account" (`profile/index.js:360-362`); the website has a button that opens a password form (`AccountSettings.js:92-113`). |
| Email opt-out (PECR reg. 22) | **FIXED** (refinements) | `User.emailNews` (default true, migration); switch on the website profile (`AccountSettings.js:236-248`, `web-member/member_profile_1280.txt:64-65`) and in the app (`profile/index.js:347`); announcements and RSVP reminders skip members who turned it off (`app/api/v1/admin/announcements/route.js:55`, `app/api/admin/rsvp-reminders/send/route.js:115`); both carry a footer link plus `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (`lib/email.js:151-188`); `/api/email/unsubscribe` handles GET (link) and POST (one-click), signed per member (`lib/unsubscribe.js`). `curl` with a bad token gives 400 both ways. Service emails (welcome, reset, "see you at" for a booked night) don't carry it, which is right. Refinements: NEW-4 (no switch at sign-up, GET unsubscribes on link prefetch, 1-year link expiry). |
| Password rule mismatch (6 vs 8) | **FIXED** | App sign-up `register.js:66`, change password `change-password.js:13`, server `validators.js` and `app/api/profile/password/route.js` all use 8. |
| Change password | **FIXED** (new) | `mobile/app/change-password.js` needs the current password; the server checks it, rate-limits and signs out other sessions. |
| Privacy manifest collected data | **FIXED** | `ios.privacyManifests` (`app.config.js:67-80`) lists the nine types from the round 1 label draft, all linked, none tracking; email also for Developer Advertising. Matches the label draft in round 1 5.1. |
| DM privacy disclosure | **FIXED** | Policy "Who can see it" (`consentContent.js:131-132`) says admins see a DM only when it's reported. Push previews disclosed (`:161`). |
| Stale `termsPrivacy` wording | **FIXED** | `consentContent.js:21-25`. |
| HSTS | **FIXED** | `strict-transport-security: max-age=31536000; includeSubDomains` on dev; CSP is report-only for now. |
| Retention jobs | **OPEN**, now also a policy accuracy problem | No job anywhere (grep for retention, purge, cron, `specialRequests` clean-up: nothing; `wrangler.jsonc` has no triggers). See NEW-1. |
| Hidden gallery photos keep the original | **OPEN** | `mobile/app/(tabs)/admin/photos.js:146` "The original stays on the photo server." Needed to honour "take down any photo of you" fully. |
| EXIF in gallery originals | **OPEN** | Pinstripe-API `src/lib/imageProcessing.js:36` "the original (download only) keeps it"; the app saves the original (`mobile/src/lib/gallery.js:24`). |
| Per-member "don't feature me" flag | **Dropped** (consistent) | The policy and notice now say "tell the team or our photographer on the night" (`consentContent.js:140`, `:40`), with no switch promised, so the text is accurate. Leo decision 4 still stands if he wants the flag. |
| Blank a deleted member's DMs | **OPEN** (text is accurate) | Not implemented; the policy says messages stay without your name (`consentContent.js:191`), which is true. Optional. |
| Hide message previews in push | **OPEN** (P2) | Not added. Disclosed, so not a blocker. |
| Duo: night cover aside under the tab bar | Not rechecked | Outside compliance; see the designer's round 2 report. |

---

## 2. Store-readiness checklists, rechecked

### 2.1 Apple

| Guideline | Round 1 | Now | Note |
|---|---|---|---|
| 1.1.4 / 1.2 not a hook-up or explicit app | RISK | **PASS** (low risk) | Wording fixed; consider the "kink shaming" change above. |
| 1.2 terms forbid objectionable content | PASS | **PASS** | Explicit "no sexual or explicit content" in the term and the guidelines. |
| 1.2 report objectionable content | PARTIAL | **PASS** in code | Member, photo, group and message. Message reports need the chat server, so this hinges on B5 for the store build. |
| 1.2 block abusive users | PASS | **PASS** | Unchanged; now also in chat info. |
| 1.2 act on reports within 24 hours | NEEDS LEO | **NEEDS LEO** | Promised in the guidelines; admins get a push per report. Someone has to actually do it. |
| 1.2 contact information | PASS | **PASS** | privacy@ in the policy, hello@ in the notice. |
| 2.1 complete, demo account | FAIL | **FAIL** | B5 plus the demo account (B8). |
| 2.3.1 no hidden dev features | PASS | **PASS** | `extra.variant` is `production` in the store config; dev sign-in stays gated. |
| 5.1.1(i) privacy policy | PASS (content FAIL) | **PARTIAL** | Good policy, but placeholders, ImgBB and NEW-1 must be fixed, and it must be live on the prod domain. Prod still runs the old `main` site. |
| 5.1.1(ii) purpose strings | FAIL | **PASS** | See B4. |
| 5.1.1(v) in-app deletion | PASS (copy FAIL) | **PASS** | |
| 5.1.2 no tracking | PASS | **PASS** | No analytics or ads added. |
| Privacy manifest | PASS (improve) | **PASS** | Collected data types filled in. |
| Privacy label, age rating | NEEDS LEO | **NEEDS LEO** | Round 1 drafts 5.1 and 5.3 still apply unchanged. |
| Export compliance | PASS | **PASS** | |

### 2.2 Google Play

| Policy | Round 1 | Now | Note |
|---|---|---|---|
| Photo and Video Permissions | FAIL | **PASS** | READ_MEDIA_* removed from the merged manifest config. Verify on the built AAB with `aapt dump permissions` or Play Console's App bundle explorer, since library manifests merge at build time. |
| Other sensitive permissions | FAIL | **PASS** | RECORD_AUDIO, READ_CALENDAR, SYSTEM_ALERT_WINDOW removed. |
| Account deletion URL | FAIL | **PASS** (copy tweaks) | `https://manchestergents.com/delete-account` once prod has it, and not behind coming-soon (NEW-3). |
| Data safety | NEEDS LEO | **NEEDS LEO** | Round 1 draft 5.2 still applies. ImgBB changes the "shared" answer only if Leo keeps it and treats it as more than a processor. |
| UGC policy | PARTIAL | **PASS** in code | Same B5 caveat for messages. |
| Sexual content policy | RISK | **PASS** (low risk) | |
| Target audience 18+ | NEEDS LEO | **NEEDS LEO** | The 18+ gate now backs the answer. |
| Privacy policy URL | FAIL | **PARTIAL** | As Apple 5.1.1(i). |
| Reviewer access | NEEDS LEO | **NEEDS LEO** | |

### 2.3 UK GDPR / DPA 2018

| Requirement | Round 1 | Now | Note |
|---|---|---|---|
| Art. 13 notice | FAIL | **PARTIAL** | Covers purposes, lawful bases, recipients, transfers, retention, rights, ICO. Add two lines: providing the account details is a condition of membership (Art. 13(2)(e)), and there's no automated decision-making (13(2)(f)). Fill the controller. |
| Accuracy of the notice | FAIL | **FAIL** (different reasons) | NEW-1 (retention claims), B7 (ImgBB missing), NEW-2 (deletion page DMs). |
| Controller, ICO fee, DPAs, transfers, DPIA, records of processing | NEEDS LEO | **NEEDS LEO** | Unchanged. |
| Special-category data | NEEDS LEO | **NEEDS LEO** | The policy says nothing about it; that's fine only if Leo decides membership doesn't reveal orientation (decision 3). |
| Storage limitation | FAIL | **FAIL** | No retention jobs. |
| Erasure | PARTIAL | **PARTIAL** | As before; ImgBB copies may survive deletion. |
| Security | PASS | **PASS** | HSTS added, 8-character passwords, change password signs out other sessions. |

### 2.4 PECR

| Requirement | Round 1 | Now | Note |
|---|---|---|---|
| Cookies | PASS | **PASS** | Policy has the cookies paragraph. |
| Marketing email opt-out | FAIL | **PASS** | NEW-4 has refinements. Soft opt-in caveat: it covers "similar products and services" to a member who signed up; the sign-up note gives notice, but a switch at sign-up is the cleaner "opportunity to refuse". |
| Push | PASS | **PASS** | |

### 2.5 Age and audience

| Requirement | Round 1 | Now |
|---|---|---|
| 18+ at sign-up, app and website | FAIL | **PASS** |
| Existing members | n/a | **OPEN** (P1, see B2) |
| Age range 18-60 | NEEDS LEO | **NEEDS LEO**: the policy says "aged 18 and over", no upper limit, so if 60 is real it needs publishing. |

---

## 3. Still blocked on Leo (decisions and accounts)

Ranked by what stops a submission first.

1. **Prod chat** (B5): approve deploying prod chat on the N100 and the `chat.manchestergents.com` tunnel. Engineering then sets the URL (section 4, E1).
2. **Prod site:** the new policy, `/delete-account` and the 18+ gate exist only on `dev`. The store URLs must point at the prod domain with this code live, so the dev → uat → prod promotion has to happen before submitting.
3. **Controller identity** for the policy's first paragraph and the ICO fee: you as a sole trader, an unincorporated club or a company, plus an address. Also the Vercel line (is prod still on Vercel at launch?) and MXroute's country.
4. **ImgBB** (B7): turn the Pinstripe backup off and delete the copies, or keep it and have it listed. This is in Pinstripe-API, so it needs your go-ahead.
5. **privacy@manchestergents.com**: make sure it exists and someone reads it within a month. The policy and the deletion page promise it.
6. **Demo account on prod** with an RSVP to a future night, for App Review and Play App access; restore the ASC and Play keys `eas.json` points at.
7. **Retention**: accept the periods the policy now states (they become engineering work in E2), or tell engineering which to change.
8. **Audience and special-category data** (round 1 decision 3), **ICO fee**, **DPAs** with Cloudflare, Expo, Google and MXroute, a short **DPIA**.
9. **Age range**: is 60 a real limit?
10. **Store forms**: privacy label, Data safety, age rating and target audience, from round 1 drafts 5.1-5.3; review notes from 5.5. They're still accurate.
11. **Reports within 24 hours**: the guidelines now promise it, so someone must own the admin push.

---

## 4. Engineering can still fix (ranked)

| # | Fix | Where | Priority |
|---|---|---|---|
| E1 | Set the store build's chat URL once prod chat is up: `"env": { "EXPO_PUBLIC_CHAT_URL": "wss://chat.manchestergents.com/ws" }` in `eas.json` → `build.production`, or default `chatUrl` for the store variant. | `mobile/eas.json` (production profile); `mobile/app.config.js:173` | P0 (after Leo's deploy) |
| E2 | **NEW-1** Make the retention table true: either build the jobs (a Workers cron trigger in `wrangler.jsonc` calling a protected route) or soften the text to what happens today. Jobs: RSVP `specialRequests` and door placeholders 30 days after the night; blank `body`, `imageUrl` and `location` of soft-deleted messages after 30 days unless a report is open; delete resolved `ChatReport` and `ContentReport` rows after 12 months; sign-up photos parked under `registration` after 24 hours. The 2-year inactivity deletion with an email first is the biggest piece; if it isn't built for launch, change that row to "Until you delete your account". | `lib/consentContent.js:108, 176-187` (text); new `app/api/cron/retention/route.js`; `wrangler.jsonc` `triggers.crons` | P0 (the policy must be accurate on submission) |
| E3 | **NEW-2** Deletion page: "Messages you've sent, in group chats and direct messages, stay without your name." and name the app: "in the MCR Gents app". | `app/delete-account/page.js:31, 44-45, 75` | P0 |
| E4 | List ImgBB in "Who helps us run things" if Leo keeps it, for example "ImgBB (backup copies of photos; [country])". | `lib/consentContent.js:156-163` | P0 if ImgBB stays |
| E5 | **NEW-3** Let the legal pages through the coming-soon gate, so the store URLs work even if prod's coming-soon mode is on: add `/privacy`, `/delete-account`, `/guidelines`, `/photo-notice` and `/api/email/unsubscribe` to `isComingSoonPublicPath`. | `middleware.js:230-235` | P0 for prod (check prod's coming-soon state before submitting) |
| E6 | Art. 13 additions: one sentence each for "providing your account details is a condition of membership" and "we don't make automated decisions about you". | `lib/consentContent.js` (`what-we-keep` and `your-rights`) | P1 |
| E7 | Ask existing members to confirm 18+ once (the `whats-new` prompt or a profile banner), stored in `ageConfirmedAt`. | `mobile/app/whats-new.js`; website profile; `PATCH /api/v1/me` | P1 |
| E8 | **NEW-4** Email opt-out refinements: (a) a switch on the sign-up step next to the note ("Email me about nights and club news", on), sending `emailNews` (the schema already accepts it); (b) make GET show a confirm button that POSTs, because mail scanners prefetch links and would unsubscribe members (RFC 8058's reason for POST); keep POST one-click for `List-Unsubscribe-Post`; (c) drop the 1-year expiry or make it much longer, since an old email's link must still work. | `components/AuthForm.js:480`; `mobile/app/register.js:197`; `app/api/email/unsubscribe/route.js:26-31`; `lib/unsubscribe.js:8` | P1 |
| E9 | "Kink shaming" wording. | `lib/consentContent.js:12`; `app/guidelines/page.js:26` | P1 |
| E10 | **NEW-5** Android "Save photo" on Android 7-9: `WRITE_EXTERNAL_STORAGE` is blocked outright, but API 24-28 need it to save. Either set `minSdkVersion: 29` in `expo-build-properties`, or replace the blanket block with a small config plugin that keeps `WRITE_EXTERNAL_STORAGE` with `android:maxSdkVersion="28"`. Play allows that. | `mobile/app.config.js:99, 164` | P1 |
| E11 | Website chat: use the six report reasons instead of "Reported from website". | `components/chat/ChatApp.js:868-872` | P2 |
| E12 | "Hide for good" for gallery photos taken down on request (delete the original, and the ImgBB copy if any). | `mobile/app/(tabs)/admin/photos.js:146`; Pinstripe-API | P1 |
| E13 | Strip EXIF from originals on ingest, or have members save the large rendition. | Pinstripe-API `src/lib/imageProcessing.js:36`; `mobile/src/lib/gallery.js:24` | P1 |
| E14 | In the app, show the policy's headings as headings: `/api/v1/content` already returns `sections`. | `mobile/app/info/[page].js` | P2 |
| E15 | "18+" on the app welcome screen and the website home / Get the app page. | `mobile/app/welcome.js`; `app/get-the-app/page.js` | P2 |
| E16 | The photography notice text changed (the take-down sentence) but its "Last updated 14 September 2026" didn't. Bump `PhotoNoticeConfig.updatedAt` when the wording changes. It's displayed from the DB, so this is an admin action, not code. | `/admin` settings | P2 |

---

## 5. New issues in detail

- **NEW-1: the policy now states retention it doesn't do.** The table at `lib/consentContent.js:176-187` and the "Nights" bullet at `:108` promise deleting RSVP notes after the night, erasing deleted messages within 30 days, deleting reports 12 months after they're resolved, and deleting accounts after 2 years without activity. No code does any of it. An inaccurate notice breaches Art. 5(1)(a) and 13. It's also exactly what a regulator checks first after a complaint. Fix: E2.
- **NEW-2: the deletion page understates what's kept.** "Messages you sent in group chats stay" implies DMs go. `DELETE /api/v1/me` keeps all messages with `userId` set to null. Fix: E3, or blank DM bodies on deletion and keep the text.
- **NEW-3: the coming-soon gate covers the legal pages.** `middleware.js:257` redirects every path not in `isComingSoonPublicPath` (`:230-235`) to `/coming-soon` for non-admins. `/privacy`, `/delete-account`, `/guidelines` and `/api/email/unsubscribe` aren't in it, so with coming-soon on, the store's policy and deletion URLs and every unsubscribe link (including the one-click POST from Gmail and Apple Mail) would hit a redirect. It's off on dev; prod's state wasn't checked (prod not touched). Fix: E5.
- **NEW-4: email opt-out refinements.** See E8. The GET-unsubscribes problem leans towards over-unsubscribing, so it's not a PECR breach, but members will lose news without knowing why.
- **NEW-5: Android save on old versions.** See E10. It's functional, not policy. Listed here because it came from the permission fix.

---

## 6. App on the simulator

The dev build `com.manchestergents.app.dev` was built in Release at 01:18 and installed on "MG Review Duo 2" (`50E154BF-…`) at 01:19. The bundle contains this round's code ("18 or over", "Report this group", "Emails about nights and club news"). Screens were opened with `xcrun simctl openurl mcrgents.dev://…` and captured with `xcrun simctl io … screenshot --display=1` (outer display, closed posture). The app was signed in as e2e test member A with `scripts/sim-sign-in.sh`. No report was sent and nothing was changed. The app was left closed, still signed in as member A.

| Check | Result | Evidence |
|---|---|---|
| Installed Info.plist purpose strings | **PASS.** Only photos, photo add, camera, location when in use and calendar, all specific. Face ID, Location Always, Microphone, Motion and Reminders are gone. The old Nov 30 build installed earlier still had them, so the store build must come from current code. | `app/installed-infoplist-usage.txt` |
| Privacy manifest in the built app | **PASS.** `NSPrivacyTracking` false, nine collected data types. | DerivedData `MCRGents.app/PrivacyInfo.xcprivacy` |
| Signed-out welcome | **PASS.** Join, Sign in, Community guidelines, Privacy policy. No "18+" shown (E15). | `app/00-launch.png` |
| In-app privacy policy | **PARTIAL.** The new text, with headings shown as plain paragraphs (E14). The `[controller name] ([address / registered office])` placeholder is visible. | `app/01-privacy.png` |
| Sign-up step 1 | **PASS.** 8-character hint; email note "Turn it off any time in your profile" (no switch, E8). The 18+ switch is on the last step (code: `register.js:280-283`). That step wasn't reached because no account was created. | `app/02-register-step1.png` |
| Profile | Signed in; top of profile. The email switch and the "Leaving the club?" row are further down. simctl can't scroll, so they were checked in code (`profile/index.js:347, 360-362`). | `app/03-profile.png` |
| Delete account sheet | **PASS.** Copy matches the API; password required; button disabled until it's entered. | `app/04-delete-account.png` |
| Report sheet (photo) | **PASS.** "What's wrong with this photo? The team reads every report within 24 hours.", six reasons, optional note. | `app/05-report-sheet.png` |
| Change password | **PASS.** Current password, 8-character minimum, explains the other sessions are signed out. | `app/06-change-password.png` |

Seen in passing (for the designer, not compliance): the "Cancel" glass button on these sheets is gold on grey with low contrast, and the report sheet's title is dimmed.

Not checked on the simulator: the iPhone Duo open and half-open postures (out of scope, and the simulator control tool wasn't used), sending a real report, and the location and calendar prompts.

---

## 7. Summary

Round 1's engineering blockers are mostly done:
- **Fixed:** B2 (18+ at sign-up, enforced server-side), B3 (guidelines reworded; Report on members, photos, groups and messages with reasons, and admin views), B4 (only the purpose strings and Android permissions the app uses) and B6 (a public `/delete-account`).
- **Also fixed:** the deletion copy, PECR email opt-out (switch, footer link, one-click `List-Unsubscribe`, filtering), the 8-character password rule, the privacy manifest data types and HSTS.
- **B1 is partial.** The new privacy policy is a real Art. 13 notice, but it isn't accurate yet. It promises retention that no code performs (NEW-1), it leaves out ImgBB, which is still backing up photos (B7, open), and it shows bracketed placeholders for the controller.
- **Still blocking a store submission:**
  1. Prod chat and the store build's chat URL (B5).
  2. Making the policy true: retention jobs or softer text, ImgBB, the controller.
  3. Shipping all of this to the prod domain, with the legal pages outside the coming-soon gate (NEW-3).
  4. Leo's store set-up: demo account, store forms, privacy inbox, ICO fee, DPAs.
- **Smaller fixes:** the deletion page's DM wording (NEW-2), a sign-up email switch, link-prefetch-safe unsubscribe, an 18+ prompt for existing members, and Android 7-9 photo saving.
