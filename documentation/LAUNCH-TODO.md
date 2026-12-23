# Launch to-do (go-live 1 January 2027)

Written 2026-12-22. Last lined up with the other sessions, App Store Connect and the three websites on 2026-12-23 at 18:20. A ✅ means done. **Leo** means only Leo can do it; those are step by step in [LEO-TODO.md](LEO-TODO.md).

## Where it stands (2026-12-23)

**UAT and live were released together, with "coming soon" still on for live only,** on 2026-12-23 with Leo's go-ahead, database updates included. The two chat safety changes below went live at 15:10 that day. **All three run the same code again** since 20:40 that day (`main` `11b4078`): the beta testers page, which stays hidden on live, the news question, report emails and Android links.

- ✅ **Tested on UAT before live:** 1,043 website tests, 77 end-to-end tests, every page as a visitor, member and admin in Chrome's and Safari's engines, the sign-up form, new and old accounts, and nearly every button. The app: every member and admin screen on the iPhone Duo simulator (folded and open), and 16 screens of the finished Android build in the emulator.
- ✅ **Fixed along the way:** an admin removing a member now deletes their photos too; the public list of nights leaves out test nights and internal details; the date someone agreed to the guidelines no longer moves when they edit their profile; a night's chat shows its name on phones; the same reference photo can be chosen twice; the phone menu closes when it should.
- ✅ **UAT app builds are ready** (2026-12-23): iPhone build 8 on TestFlight, through the "MCR Gents UAT Testers" group's public link, and Android build 5 on Google Play's internal testing since 17:11. Both get the same app update. Build 5 hasn't been opened on a real phone.
- ✅ **Beta testers page on dev and UAT** (2026-12-23, `9da6862` and `d853b61`): Admin, **Beta testers** approves and invites people, `/selected-beta-tester` tells them how to install and what to try, and their feedback is emailed to uat@manchestergents.com. Two admins invited so far, no feedback yet. It doesn't show on live.
- ✅ **Store pages** (2026-12-23): all App Store pictures are uploaded, including the header and search result. Google Play's listing, AI labels, countries and forms are saved for the live app, and it was all sent for review on 2026-12-23. All 12 forms are done, including Sign-in details, Target audience and Data safety. The precise location question is answered and Managed publishing is on. Build 3's production release went with it. Left there: wait for Google, then publish on 1 January.
- ✅ **Live app builds are made** (2026-12-23): iPhone build 5 and Android build 3, with the chat safety changes. Uploaded nowhere.
- ✅ **The two chat safety changes are on UAT** (2026-12-23): database, chat server, website and an app update for the installed UAT apps. 1,055 website, 452 app and 187 chat server tests pass, and the end-to-end tests pass on UAT, apart from the ones for payments and the maintenance page, which were skipped. The app update hasn't been opened on a real phone.
- ✅ **They're on live too** (2026-12-23, Leo's yes): database backed up and updated, then the chat server, then the website. All the tests passed again first. Nothing was posted on live to test it; UAT runs the same code and was tested. What they do:
  - **Private chats without photos** (`3e89fbb`).
  - **A reported photo is hidden at once**, and one that may show someone under 18 is locked (`43cecc0`).
  - **Order on each site:** the database update `20261223200000_held_photos` first, then the chat server, then the website. Without the update, sending photos, admin pages and account deletion fail.
  - **Both live apps were rebuilt after it** (2026-12-23): iPhone build 5 and Android build 3 replace builds 4 and 2. The new report screens were checked on an iPhone simulator, not on Android.
- ✅ **UAT's support setting** is on GitHub's `uat` branch (`d40131f`, 2026-12-23), so the next UAT release keeps support on.
- ✅ **Checked again on 2026-12-23, 13:40:** all three sites and chat servers answer, UAT and live run the same website code, the databases match it, last night's backups worked, and the website and app tests pass on live's code. The chat server's tests weren't run again; its code on live hasn't changed since the overnight release.
- [ ] **"Open the app" bar** (`f10c201`): **Leo** tries it from Spark on a real phone.

**Then, in this order:**

1. [ ] Stop adding features. Suggested: 24 December.
2. ✅ UAT brought up to `dev`, migrations first (2026-12-23).
3. ✅ The same on live, "coming soon" still on (2026-12-23).
4. [ ] Try the live store apps and their notifications on real phones. ✅ iPhone build 5 is on TestFlight for Leo (2026-12-23). Android build 3 is on internal testing for Leo's two Google accounts (2026-12-23, 19:10). Suggested: by 28 December.
5. [ ] Submit by 29 December.

**Not tested on UAT:** choosing a cover, uploading in the night's Photos and Sharing tabs, and an admin saving a member's details.

**Android on 1 January is possible again, but not certain.** Leo said on 2026-12-22 that Google has made the account an organisation. Google asks for 72 hours after that before a new app is submitted, so not before the end of 25 December. The 12-tester rule doesn't show on the live app's Dashboard (2026-12-23), so it then depends on Google's review. Until it's public, internal testing takes up to 100 people by invite link.

## Decisions from the readiness check (2026-12-23)

An informed reading, not legal advice. Each is **Leo's** call; the steps are in [LEO-TODO.md](LEO-TODO.md), step 10.

- [ ] **Reports must reach a person.** They alert admins by notification only, and no live admin has notifications on. Turn them on for at least two admins. ✅ Reports are also emailed to reports@manchestergents.com (on live 2026-12-23).
- [ ] **News emails:** ✅ off until they say yes, asked in the welcome story (on live 2026-12-23, app update included).
- [ ] **The EU trader answer:** Apple has "not a trader" and Google has "trader" (both Leo's answers, 2026-12-23). Check with a solicitor, now that support payments are planned, and make them match.
- [ ] **Online Safety Act:** ✅ both assessments drafted (2026-12-23), kept outside this repo. **Leo** checks, completes and signs them, and registers with the National Crime Agency.
- [ ] **Guidelines:** add how to complain or appeal, and how child-abuse content is reported to the authorities. ✅ Wording drafted, waiting for Leo.
- [ ] **Privacy policy:** a link by the website's sign-up form, what stays after an account is deleted, the club's inbox, and how complaints are handled. ✅ Wording drafted, waiting for Leo.
- [ ] Say in the Apple review notes that support is paid for on the website, once it opens.
- [ ] Keep reports when the person who made them leaves the club.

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
- ✅ **Security headers on the Worker:** CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy` and frame protection. On dev and UAT since 2026-12-22, nothing blocked on any page tested. On live too, and no profile photo there is on Cloudinary any more (2026-12-22).
- ✅ **Mute a chat**, per chat, synced across devices. No pushes while muted; mentions still come through (as WhatsApp and iMessage do). On dev and UAT since 2026-12-22.
- ✅ **@mentions in group chats:** a picker as you type `@`, highlighted in the bubble, and a push even when the chat is muted. On dev and UAT since 2026-12-22.
- ✅ **Search inside a chat:** find a message and jump to it (app and website). On dev and UAT since 2026-12-22.
- ✅ **Privacy policy blanks** filled in on 2026-12-22 (company details, MXroute in Finland, Vercel until December 2026).
- ✅ **ICO data protection fee:** Leo applied and set up the Direct Debit on 2026-12-22.
- [ ] **Leo:** when the ICO's confirmation comes, check it's in the name of PinstripeHQ Ltd, with the registered office the privacy policy gives, and keep the registration number.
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
- ✅ **Two review accounts are on live** (2026-12-23), one each for Apple and Google: confirmed, not admins. Passwords set and typed into both stores the same day. [ ] **Leo:** try each one in the live app once ([LEO-TODO.md](LEO-TODO.md), step 12).
- [ ] **Apple 1.2:** ✅ the review notes say reports are acted on within 24 hours and give a contact address (2026-12-23). **Leo:** check someone reads the club's Gmail, where that address goes. Check that an admin is alerted when a report comes in: this needs a real (non-test) member to report something, as test members never alert anyone. **On live no admin has notifications set up yet** (checked again 2026-12-23, 18:20), so a report would only be saved under Notifications. Leo and the other admins need to sign in to the live app and allow them.
- ✅ **App Store Connect forms** (2026-12-23, all seen saved): App Privacy published, review contact added, every country except China mainland, and **not a trader** in the EU (Leo's declaration: the nights make no money and the £4.99 only covers costs). The pictures and review sign-in are in too, so only the build is left.
- ✅ Play Console: Data safety answered and the content rating done (2026-12-23). ✅ Target audience (18+) and Sign-in details saved (2026-12-23).
- ✅ **Store listings** (2026-12-23): text, links, price and approved pictures are in both stores.
- ✅ **Both live app records exist:** App Store Connect (Apple ID number `6850910242`, App Information complete, bundle ID registered) and Play Console (made in November as a draft; its forms are all saved, 2026-12-23).
- ✅ App Store uploads use the key Expo has stored since October (2026-12-22). UAT build 7 went to TestFlight that way.
- [ ] **Production app builds** (how; the Android signing key is on Expo since 2026-12-23): `mobile/package-lock.json` isn't in git, so Expo would pick newer package versions than the ones tested. Build from a clean worktree with the tested lockfile copied in, and an `.easignore` that is `.gitignore` without its `package-lock.json` line plus `mobile/.gitignore`'s lines.
- ✅ **Notifications in the live builds** (2026-12-23): `google-services.json` is in Expo's `production` environment, and the live iPhone app is linked to the same Apple notifications key as UAT. `credentials:configure-build` didn't link it, so check for it on any new app. Still to do: a real notification on a real phone.
- [ ] **Live Android build 4, on hold** (Leo, 2026-12-23): goes to Google before launch, once no other changes are waiting. It moves the live app to its own Firebase project and adds the real app icon to notifications. The steps, in order, are in the KB article. Don't make a live Android build without them.
- ✅ **iPhone signing for the live app:** Leo signed in to Apple, and it's set up (2026-12-23).
- ✅ **Store uploads:** `submit.production` for iPhone is filled in (2026-12-23). Android goes up by hand until there's an upload key.
- [ ] **Leo, can wait until after launch:** a new Play upload key file (`STORE-RECORDS.md`, section 5). Until then Leo drags each Android build into Play Console, as on 2026-12-23.
- ✅ **The 14-day test with 12 people doesn't show** on the live app's Dashboard (2026-12-23).
- ✅ **Google Play account is an organisation** (Leo, 2026-12-22). Submit the live app no sooner than 72 hours after.
- ✅ **Google child safety standards:** on the community guidelines page (`/guidelines#protecting-children`) since 2026-12-22, in Leo's approved wording.
- Everything to paste into both stores is in [STORE-RECORDS.md](STORE-RECORDS.md).
- ✅ **Production is up for the reviewers**, with "coming soon" on: the app's API, chat and the legal pages answer (2026-12-22). It has had the launch version since 2026-12-23.
- [ ] Submit by **29 December**: review over the holidays can take several days.

## Release (see the KB article for the steps)

- ✅ UAT is on its Worker (2026-12-22), and all four platforms were tested there that night.
- ✅ **Launch rehearsed on UAT** (2026-12-22): "coming soon" on, off by hand, and off by its own timer, checked as a visitor, member, admin and in the app. Visitors see a change within about 15 seconds, and the timer opened the site within 3 seconds of its time. Not covered: a member who isn't a beta tester (only test sites hold them back).
- ✅ The admin page now says only admins get in during "coming soon", and that the app isn't affected (2026-12-22; on live since 2026-12-23).
- ✅ **The new site is live behind "coming soon"** (2026-12-22, 12:06 UTC, Leo's go-ahead): Worker `mg-site` on www and the bare domain, the 20 waiting migrations run, live chat up, 134 members' profile photos moved off Cloudinary (0 failed). Everyone was signed out of the website once. The deploy doesn't launch the site: turning "coming soon" off (Admin, Security) does.
- ✅ **The four 2027 nights are published on live** (2026-12-22, 23:16), with their one-liners. February has its first RSVP.
- [ ] **Leo:** covers for the four nights. None has one, so the site borrows a photo and share cards are plain navy.
- [ ] **Leo:** send a chat message on the live site (<https://www.manchestergents.com/login?admin=1>), and open a past night's gallery. No message has ever been sent there.
- ✅ **The old copies of the site on Vercel are paused** (`mg-new`, `mg-uat`, `mg-dev`; 2026-12-22, Leo's go-ahead), and mcr.gent, which `mg-new` served, now redirects to www.
- ✅ `main` is the new site and prod deploys from it on Cloudflare; Vercel `mg-new` is disconnected from GitHub (2026-12-22, Leo's go-ahead).
- ✅ chat-prod on the VPS (`chat-prod` in `/opt/mg-chat/compose.yml`, same image as chat-uat). Read receipts count from 2026-12-22 on live. A stopped copy is on the N100 (`/opt/stacks/mg-chat-fallback`), checked the same day: same images and settings as live. It hasn't been started yet.
- ✅ Live failover drill for the database and every site (2026-12-22, 12:18 UTC, passed). Not covered: chat running from the N100 copy, and losing the VPS altogether.
- ✅ Uptime monitor deployed with the Cloudflare notes (2026-12-22).
- ✅ The uptime monitor checks the live chat too (2026-12-22).
- [ ] Production app builds with update signing. They must be **new builds**: the links in our emails opening the app is a change to the native app, so no over-the-air update can add it, and existing test builds won't get updates made from this code.
- [ ] **Leo: Android's signing fingerprints**, so the links in our emails open the Android app. In Play Console, open Test and release, then App integrity, then App signing, and copy the "SHA-256 certificate fingerprint" for the UAT app and the live app into `lib/appLinks.js`. ✅ Three each for UAT and live are in (on the sites since 2026-12-23). They aren't secret. Until then Android opens the website, as now. iPhone needs nothing.
- [ ] **Deploy the website before installing the new builds.** Phones read the site's link file when the app is installed or updated. Afterwards tap a real confirm link and a night's link in Mail on an iPhone and in Gmail on Android. Every link to our own site in our emails goes to the app first (`lib/emailLinks.js`, addresses under `/go/`); other sites' links and pages the app doesn't have stay in the browser. A link opened inside another app's own browser may still show the website, which works too.

## Launch day, 1 January

- [ ] **Existing members confirm their email address** (Leo, 2026-12-22). All 135 have one, but the email check marked them as confirmed without asking. Once the new code and its migrations are live, and before "coming soon" goes off: `node scripts/ask-to-confirm-email.mjs` on live says how many, `--yes` does it, `--undo --yes` lets everyone in if email breaks. Never on dev or UAT: they hold copies of real members and email them for real. Send one real confirmation email from live first.
- [ ] **The "what's new" story** is built on `dev`, website and app (2026-12-22): once per member, on whichever they open first. People who join on the new site get a welcome version instead. Run the migration `20261223110000_whats_new_seen` **before** deploying this code: every signed-in page reads the new column.
- [ ] **Square the reference photos** once the new site is live: `node scripts/square-reference-photos.mjs` says what it would do, `--yes` does it, once for each copy of the site. Give it that copy’s own `DATABASE_URL`, `PINSTRIPE_API_URL`, `PINSTRIPE_MANAGEMENT_TOKEN` and `NEXT_PUBLIC_PINSTRIPE_SITE_SLUG`; it stops if they’re from different copies. Without it a reused photo is cropped round the middle of the original instead; there are no black corners either way.
- [ ] **Support the club opens on launch day** (Leo, 2026-12-22): ✅ live Stripe keys on the prod Worker (2026-12-23), ✅ the `supporters` migration on live, then **Leo** pays, checks the badge, cancels and refunds himself. If it isn't ready, the story ends on the app. Before that:
  - [ ] **The new UK subscription rules start the same day** and cover contracts made from 1 January 2027 ([government guidance](https://www.gov.uk/government/publications/subscription-contracts), final version of 10 December 2026; a reading of it, not legal advice). Written on 2026-12-23: the key facts above the button and above Stripe's, the full terms on their own page and in an email after joining, an email when support is stopped or ends, a reminder every six months, and a full refund when someone stops in their first 14 days. Stripe's own button says "Pay and subscribe", which is clear enough. Still to do:
    - ✅ On dev since 2026-12-23 (`9e2e464`, Leo's OK). No database change. A test member joined and stopped there through Stripe's own messages, with a full refund.
    - ✅ Stripe's sandbox (2026-12-23): `invoice.upcoming` is on the webhook, and a test clock showed Stripe sending it 7 days before a payment, so that setting was already right. The dev website accepted it.
    - ✅ Stripe's live account (2026-12-23, Leo's OK): the webhook is made with all seven events, and "Upcoming renewal events" was already at 7 days. Without both, no reminder is ever sent, and a missing reminder breaks the rules.
    - [ ] Turn off Stripe's own reminder email ("Send emails about upcoming renewals", still on in live) once ours has been seen arriving, so nobody gets two. Details in `ENVIRONMENTS.md`.
    - [ ] **Leo:** ask a solicitor and the accountant about the list in [SUPPORT-LEGAL-CHECKS.md](SUPPORT-LEGAL-CHECKS.md).
    - [ ] **Leo, from launch on:** when someone asks to stop by email, end it in Stripe within three working days; our email about it then goes by itself. If they wrote in their first 14 days but you end it after, refund them in Stripe yourself. Reply to complaints within five working days.
  - ✅ On for UAT with Stripe's sandbox and the limited key (2026-12-23, Leo's OK): joining, changing, cancelling, refunds and Stripe's own messages all tested there.
  - [ ] Live: the publishable key in `wrangler.jsonc`, both secrets on the Worker, then deploy. **Wait about five minutes before the first payment:** for half a minute after UAT's deploy, some of Stripe's messages still reached the old copy and got "support is off". Stripe sends those again by itself.
  - ✅ **Limited Stripe keys** (2026-12-23): the sandbox one passed every call the site makes, custom amounts and refunds included, with six permissions on Write (Customers, Checkout Sessions, Subscriptions, Invoices, Charges and Refunds, Customer Portal) and the rest on None. Leo made the live one; it was checked by reading only, so its Write settings are first used when Leo pays on launch day. Neither is on a Worker yet.
  - ✅ Live card retries are two weeks (up to 8 tries), then cancel, as the page says; one subscription per customer is on (seen 2026-12-23).
  - ✅ The live webhook, `MG live website` (2026-12-23). Nothing answers it until the live keys are on the Worker.
  - ✅ The live webhook's signing secret is in 1Password (2026-12-23): `Stripe Live API Key`, field `webhook_signing_secret`. It goes on the prod Worker as `STRIPE_WEBHOOK_SECRET`.
  - [ ] Cancelling on Stripe's own page turned off.
- [ ] **Launch emails:** the plan to send through Cloudflare is stuck, as Cloudflare refuses every send in the trial. A support ticket is drafted for **Leo** to open. Until it works the site sends through MXroute, as now, which is fine for confirming addresses. MXroute bans marketing email and Cloudflare says its service is for transactional email only, so **Leo** decides how any news to all members goes out. MXroute says one of its servers is having trouble, without saying which: check it isn't ours before launch day's emails.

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
- ✅ `/api/events` no longer shows the test nights (2026-12-23).
- "Show my full name" has no effect while a preferred name is set, and the website has no way to clear that name.
- An unsent chat message on a computer follows you into the next chat you open. WhatsApp keeps it with its own chat.
- After Cancel in Private details, keyboard focus goes back to the top of the page.
- iPhone Duo: unfolding with a message's menu open can leave the message box halfway up until you tap the chat. In Plan a night, the date squeezes its label when folded.
- If the database fails at the moment someone saves their profile, photo or password, the website signs them out.
- The reasons a session ends are in both `lib/auth.js` and `lib/signedOut.js`: one shared function would keep them the same.

Never tested, because a simulator can't: push notifications, the camera, real keyboards and autofill, VoiceOver and TalkBack themselves, Safari on a real iPhone, and a real iPhone Duo.
