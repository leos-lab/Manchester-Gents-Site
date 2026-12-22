# Launch to-do (go-live 1 January 2027)

Written 2026-12-22. A ✅ means done. **Leo** means only Leo can do it.

## Leo's decisions (2026-12-22, before the overnight sprint)

- **Sign-up: email check only.** New members confirm their email address, then they're in. No admin approval step.
- **No mock-ups needed** for mute, @mentions and search inside a chat: build them following iMessage/WhatsApp, in the navy/gold theme, and show screenshots in the morning.
- **Allowed overnight without asking:**
  - bring UAT up to date and test every screen, button and platform on UAT;
  - deploy the dev website, rebuild chat-dev, and run new migrations on the dev database (host checked first);
  - the Pinstripe-API switch (`api.pinstripehq.com` to the VPS, its DNS, the N100 copy stopped but installed, the mirror);
  - publish dev app updates and push `dev`.
- **Release prep:** move UAT onto its Worker and set up the prod Worker config (Hyperdrive, secrets), but **don't deploy prod**.
- **Not allowed:** prod deploys, the prod DB migration, merging to `main`, store submissions, installing on Leo's iPhone.

## Leo's decisions (2026-12-22, morning)

- **Search covers the whole chat**, including messages from before a member joined. Scrolling back already did.
- **Blocking on the website too.**
- **Photo service:** put the fixes live.
- **Test photos** in dev's galleries are fine, as long as none are in production.
- **ImgBB dropped** (his yes, "just make sure we don't lose pics"). All 1,667 photos were checked on R2 first and the one missing live photo was copied over.
- **Photos through Cloudflare's cache**, at `cdn.pinstripehq.com`.
- **All genders are welcome:** nothing should say the club is just for men.
- **PinstripeHQ Ltd owns and runs the website and app.** Manchester Gents itself is an Instagram group, not a legal entity, so the company is the data controller and the name on the store accounts.

## Close before launch

- ✅ **Sign-up checks:** new members confirm their email address, no admin approval (Leo's choice; architect review round 1, `documentation/reviews/round1-architect.md`). On dev and UAT since 2026-12-22. `e2e/email-verification.e2e.test.mjs` passes on both.
- ✅ **Security headers on the Worker:** CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy` and frame protection. On dev and UAT since 2026-12-22, nothing blocked on any page tested. Prod's own image hosts aren't checked: 134 profile photos on prod are still on `res.cloudinary.com`, so run `scripts/migrate-photos-to-pinstripe.mjs` with the release or the CSP blocks them.
- ✅ **Mute a chat**, per chat, synced across devices. No pushes while muted; mentions still come through (as WhatsApp and iMessage do). On dev and UAT since 2026-12-22.
- ✅ **@mentions in group chats:** a picker as you type `@`, highlighted in the bubble, and a push even when the chat is muted. On dev and UAT since 2026-12-22.
- ✅ **Search inside a chat:** find a message and jump to it (app and website). On dev and UAT since 2026-12-22.
- ✅ **Privacy policy blanks** filled in on 2026-12-22 (company details, MXroute in Finland, Vercel until December 2026).
- [ ] **Leo:** check PinstripeHQ Ltd pays the ICO's data protection fee (£52 a year for a small company, <https://ico.org.uk/fee-guide>), as it decides how members' information is used.
- ✅ **ImgBB's old copies:** the club's 270 files (all three stages, profile photos included) were deleted on 2026-12-22, with Leo's yes. Nothing in the club's databases points at ImgBB, production's cover included. Another 1,051 records there belong to London York and London Dapper Society (same photo service); all of those are on R2 too.
- ✅ **Photo service:** no more ImgBB delete links in public lists, admin pages closed, and only the websites' servers can make a gallery (2026-12-22).
- ✅ **Galleries closed to people who aren't signed in** (gallery passes, see `app-api.md`): on for dev, UAT and the live site since 2026-12-22. All 15 live galleries answer 401 without a pass. To step back, empty `MEMBERS_ONLY_SITES` on the photo service first, then roll the website back. Still to try: a live gallery as a signed-in member.

## Store requirements

Checked in the code 2026-12-22:

- ✅ Account deletion in the app (`mobile/app/delete-account.js`, with the password and a confirmation). Apple 5.1.1(v).
- ✅ Report a message (`ChatRoom` menu "Report this message") and block a member (chat info and their profile; on the website too since 2026-12-22). Admins see reports at `/admin/chat-reports`. Apple 1.2 (user-generated content).
- ✅ Agreeing to the community guidelines and confirming you're an adult at sign-up (`mobile/app/register.js`). Apple 1.2 needs terms that rule out objectionable content.
- ✅ Privacy policy in the app (`info/privacy`) and a privacy manifest (`privacyManifests` in `mobile/app.config.js`).
- ✅ Permission texts for the camera, photo library and saving photos.
- ✅ Sign in with Apple isn't needed: the app has no third-party sign-in (Apple 4.8).
- [ ] **Leo:** a **review account for Apple and Google.** Sign-in is required, so reviewers need a ready member with a confirmed email address, with notes saying what the club is and that a night's chat opens after you RSVP. Create a member for this on prod, not a test member.
- [ ] **Apple 1.2:** say in the review notes that reports are acted on within 24 hours, and give a contact address. Check that an admin is alerted when a report comes in: this needs a real (non-test) member to report something, as test members never alert anyone.
- [ ] **Leo:** App Store Connect, the **App Privacy** labels (from the privacy manifest: contact info, photos, user content, identifiers; no tracking).
- [ ] **Leo:** Play Console, the **Data safety** form, the content rating questionnaire and target audience (18+).
- [ ] **Leo:** store listings: name "Manchester Gents", screenshots (6.9" iPhone, and Android phone), description, support URL and privacy policy URL.
- [ ] **Leo:** the production App Store Connect record and Play app (`com.manchestergents.app`; only the UAT ones exist).
- ✅ App Store uploads use the key Expo has stored since October (2026-12-22). UAT build 7 went to TestFlight that way.
- [ ] **Production app builds:** `mobile/package-lock.json` isn't in git, so Expo would pick newer package versions than the ones tested. Build from a clean worktree with the tested lockfile copied in, and an `.easignore` that is `.gitignore` without its `package-lock.json` line plus `mobile/.gitignore`'s lines.
- [ ] **Leo:** a new Play upload key file (steps in `STORE-RECORDS.md`, section 5).
- [ ] **Leo:** check in Play Console whether the **14-day test with 12 people** applies. If it does, Android can't be public before about 12 January.
- ✅ **Google child safety standards:** on the community guidelines page (`/guidelines#protecting-children`) since 2026-12-22, in Leo's approved wording.
- Everything to paste into both stores is in [STORE-RECORDS.md](STORE-RECORDS.md).
- [ ] **Production must be up before submitting:** reviewers use the live website and chat through the app. "Coming soon" stays on meanwhile, and the new code lets the app and the legal pages through (today's live site doesn't).
- [ ] Submit by **29 December**: review over the holidays can take several days.

## Release (see the KB article for the steps)

- ✅ UAT is on its Worker (2026-12-22), and all four platforms were tested there that night.
- ✅ **Launch rehearsed on UAT** (2026-12-22): "coming soon" on, off by hand, and off by its own timer, checked as a visitor, member, admin and in the app. Visitors see a change within about 15 seconds, and the timer opened the site within 3 seconds of its time. Not covered: a member who isn't a beta tester (only test sites hold them back).
- ✅ The admin page now says only admins get in during "coming soon", and that the app isn't affected (2026-12-22; on dev, reaches live with the next release).
- ✅ **The new site is live behind "coming soon"** (2026-12-22, 12:06 UTC, Leo's go-ahead): Worker `mg-site` on www and the bare domain, the 20 waiting migrations run, live chat up, 134 members' profile photos moved off Cloudinary (0 failed). Everyone was signed out of the website once. The deploy doesn't launch the site: turning "coming soon" off (Admin, Security) does.
- [ ] **Leo:** sign in on the live site (<https://www.manchestergents.com/login?admin=1>) and send a chat message: no test member exists there, so signed-in pages haven't been tried on live.
- ✅ **The old copies of the site on Vercel are paused** (`mg-new`, `mg-uat`, `mg-dev`; 2026-12-22, Leo's go-ahead), and mcr.gent, which `mg-new` served, now redirects to www.
- ✅ `main` is the new site and prod deploys from it on Cloudflare; Vercel `mg-new` is disconnected from GitHub (2026-12-22, Leo's go-ahead).
- ✅ chat-prod on the VPS (`chat-prod` in `/opt/mg-chat/compose.yml`, same image as chat-uat). Read receipts count from 2026-12-22 on live. A stopped copy is on the N100 (`/opt/stacks/mg-chat-fallback`), checked the same day: same images and settings as live. It hasn't been started yet.
- ✅ Live failover drill for the database and every site (2026-12-22, 12:18 UTC, passed). Not covered: chat running from the N100 copy, and losing the VPS altogether.
- ✅ Uptime monitor deployed with the Cloudflare notes (2026-12-22).
- ✅ The uptime monitor checks the live chat too (2026-12-22).
- [ ] Production app builds with update signing. They must be **new builds**: the links in our emails opening the app is a change to the native app, so no over-the-air update can add it, and existing test builds won't get updates made from this code.
- [ ] **Leo: Android's signing fingerprints**, so the links in our emails open the Android app. In Play Console, open Test and release, then App integrity, then App signing, and copy the "SHA-256 certificate fingerprint" for the UAT app and the live app into `lib/appLinks.js`. They aren't secret. Until then Android opens the website, as now. iPhone needs nothing.
- [ ] **Deploy the website before installing the new builds.** Phones read the site's link file when the app is installed or updated. Afterwards tap a real confirm link and a night's link in Mail on an iPhone and in Gmail on Android. Every link to our own site in our emails goes to the app first (`lib/emailLinks.js`, addresses under `/go/`); other sites' links and pages the app doesn't have stay in the browser. A link opened inside another app's own browser may still show the website, which works too.

## Launch day, 1 January

- [ ] **Existing members confirm their email address** (Leo, 2026-12-22). All 135 have one, but the email check marked them as confirmed without asking. Once the new code and its migrations are live, and before "coming soon" goes off: `node scripts/ask-to-confirm-email.mjs` on live says how many, `--yes` does it, `--undo --yes` lets everyone in if email breaks. Never on dev or UAT: every email there goes to one test inbox. Send one real confirmation email from live first.
- [ ] **The "what's new" story** is built on `dev`, website and app (2026-12-22): once per member, on whichever they open first. People who join on the new site get a welcome version instead. Run the migration `20261223110000_whats_new_seen` **before** deploying this code: every signed-in page reads the new column.
- [ ] **Square the reference photos** once the new site is live: `node scripts/square-reference-photos.mjs` says what it would do, `--yes` does it, once for each copy of the site. Give it that copy’s own `DATABASE_URL`, `PINSTRIPE_API_URL`, `PINSTRIPE_MANAGEMENT_TOKEN` and `NEXT_PUBLIC_PINSTRIPE_SITE_SLUG`; it stops if they’re from different copies. Without it a reused photo is cropped round the middle of the original instead; there are no black corners either way.
- [ ] **Support the club opens on launch day** (Leo, 2026-12-22): live Stripe keys on the prod Worker, the `supporters` migration on live, then **Leo** pays, checks the badge, cancels and refunds himself. If it isn't ready, the story ends on the app.

## Known small things, for after launch unless Leo says otherwise

Found testing UAT on 2026-12-22. None loses messages or lets anyone in who shouldn't be.

Chat, app:
- Flicking up while a burst of messages is arriving can pull you back down (Android, 3 of 8). A second flick works.
- Jumping to a search result clears the number on the "latest messages" button, though those messages are still unread (iPhone and Android).
- Tapping a group's name does nothing; WhatsApp opens the group's info.
- Turning the phone straight after a jump can move the chat by a line.
- A scroll by TalkBack or VoiceOver just after a jump, a fold or a turn can be undone.

App, elsewhere:
- Members: "Joined in Nove…" is cut off (`lib/memberWall.js`). At very large text, names are too.
- iPhone Duo: folding while an admin edits a member loses what was typed; Home and the admin overview cross the fold when half open.
- Android: the emoji search cursor is teal and the fifth skin tone is cut off (both need a new build); a full-screen gallery photo has an empty band at the top; a profile opened by a link that starts the app opens partway down.
- Notifications shows only the newest 60, and opening it marks them all read.
- Gallery photos stay in the phone's cache after signing out.

Website:
- ✅ Blocking and unblocking on the website: a member's profile, a direct chat's Info and message menus (Leo asked for it, 2026-12-22).
- The chat list flashes "Offline. Reconnecting…" on every short drop.
- A block made in the app shows in a chat open on the website once you come back to its tab, not while you watch: the chat server doesn't tell a member's other devices.
- Admin: "Make a reset link" acts without asking first.
- Links inside sentences are marked by colour alone, and night pages skip a heading level (accessibility).
- `/api/events` shows the test nights to anyone (nothing private).
- If the database fails at the moment someone saves their profile, photo or password, the website signs them out.
- The reasons a session ends are in both `lib/auth.js` and `lib/signedOut.js`: one shared function would keep them the same.

Never tested, because a simulator can't: push notifications, the camera, real keyboards and autofill, VoiceOver and TalkBack themselves, Safari on a real iPhone, and a real iPhone Duo.
