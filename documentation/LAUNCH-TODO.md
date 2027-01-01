# Launch to-do (go-live when Leo says, planned for 1 January 2027)

Written 2026-12-22. Last checked against the code, the three websites, the databases, both stores and the other sessions on 2026-12-24 at 13:00. A ✅ means done. **Leo** means only Leo can do it; those are step by step in [LEO-TODO.md](LEO-TODO.md).

## Checked 2027-01-01, 22:00

- Not launched: "coming soon" is still on, and neither app is public.
- **Apple approved 1.0.1** (build 9). It waits for Leo to release it. **Google is still reviewing 1.0.1** (build 12), and its "Publish 12 changes" is still 1.0.0.
- Still open on live: no covers on the four nights, one admin with notifications, no payment made.
- `app-1.0.1-next` is on GitHub since today. It stays out of `dev` until 1.0.1 is released.

## Updated 2026-12-26

- [x] **Live release, done early on 27 December** (Leo: "Put it all live"): the 18-or-over question, reported photos hidden, the short guidelines and new privacy wording, "24 hours, and always within 48", all three newer safety changes, and the gallery photo wording. Website, chat server, database and app updates.
- [ ] Leo signs in on live, website and app, answers the two questions and looks round. Nothing has been checked there signed in, as live has no test member.
- [x] Cloudflare's stored link cards are cleared, and the stopped standby chat server on the N100 has live's version (2026-12-27).
- [x] **Three more safety changes Leo chose on 26 December:** on live since 27 December.
- Checked on live, 2026-12-26: website, chat and database healthy; "coming soon" on; 138 members; no open reports; none of the four nights has a cover; only Leo's phone gets alerts.

## Where it stands (2026-12-24)

**The website, chat and both apps are ready for launch on the technical side.** Dev, UAT and live run the same website code (`main` `279e5dd`, checked 2026-12-24 at 22:10), with "coming soon" on for live only. Both live apps are with the stores. What's left is mostly Leo's: covers, a second admin's notifications, the legal steps, and trying things on real phones.

- ✅ **iPhone app 1.0.1 (build 9) sent to Apple for review** (2026-12-27, 12:48), set to release by hand. It replaced 1.0.0, which was approved on 25 December and never released.
- ✅ **Android app 1.0.1 (build 12) sent to Google for review** (2026-12-27, 14:39), with managed publishing on. 1.0.0 (build 4, approved 26 December) still shows under "Changes ready to publish", because Google can't take out one item alone. **Don't press "Publish 12 changes": that would publish 1.0.0.**
- ✅ **Tests on live's code** (2026-12-24): 1,399 website, 512 app (3 skipped), 196 chat server and 71 update server tests pass. So do lint and the live build.
- ✅ **End-to-end tests on dev** (2026-12-24): 84 pass, none fail. Not run: payments, and the 3 for the maintenance page. They weren't run on UAT after today's release; it has the same code.
- ✅ **Live checked** (2026-12-24): website, chat, photos and app updates answer; all 45 database updates are in; security headers and certificates are fine; last night's backups worked and are copied to the Mac and to R2; the standby database is level.

**New since the list of 23 December:**

- ✅ **Members tab, Admin inside Home, and "On the door" only around a night** (`6bf38de`): on UAT and live since 2026-12-23, 21:35. Members who haven't opened the new app or site yet can't be messaged.
- ✅ **App updates members can see** (`99262b1`): a "Just a few tweaks" screen on opening, or an "Update ready" pop-up. On UAT and live since 2026-12-24, 00:05. "Reopen now", "Later" and opening from a real notification haven't been tapped yet.
- ✅ **App updates can carry new fonts and pictures** (`427ef9d`). Never publish an update from a copy of the code older than this.
- ✅ **Counting visits, without cookies** (2026-12-24, 12:15): on for all three websites, with the privacy policy updated. Apps are counted on all three since 2026-12-24, 22:00. The numbers are on a private page of pinstripehq.com, for Leo only.
- ✅ **Request logs are off on the live website** (seen in Cloudflare on 2026-12-24), as the privacy policy says.
- ✅ **Apple account is now PinstripeHQ Ltd** (2026-12-23), so the App Store shows the company as the seller.
- ✅ **Google Search Console** is set up, and the sitemap sent (2026-12-24). [ ] Check in a day or two that Google has read it.

**Then, in this order:**

1. [ ] **Stop adding features now.** The visit counting went live today. From here only fixes, as a change to the app itself would mean new builds and new reviews.
2. [ ] Try the live apps on real phones, notifications included. Suggested: by 28 December. iPhone 1.0.1 (build 9) is on TestFlight. Android 1.0.1 (build 12) is on internal testing (2026-12-27, 15:18).
3. ✅ Sent to both stores (2026-12-23).
4. [ ] Watch for questions from Apple and Google, and answer quickly. Leave both review accounts, their passwords and their private chat alone until both apps are approved.
5. [ ] Launch on 1 January (below).

**UAT testing has hardly started** (2026-12-24): two testers, both admins, no feedback, and one ordinary member approved. The testers page and the apps are ready for more.

**Not tested on UAT:** choosing a cover, uploading in the night's Photos and Sharing tabs, and an admin saving a member's details.

**If a store isn't done by 1 January:** the website can open without the apps. Android can be shared with up to 100 people by internal testing link until Google approves it.

## Decisions from the readiness check (2026-12-23)

An informed reading, not legal advice. Each is **Leo's** call; the steps are in [LEO-TODO.md](LEO-TODO.md), step 10.

- [ ] **Reports must reach a person.** ✅ Reports are also emailed to reports@manchestergents.com (on live 2026-12-23), a test email to that address reached Leo, and a test push arrived on Leo's phone (both 2026-12-24). The report from 2026-12-23 came before both were working, and is now closed. ✅ On dev, UAT and live since 2026-12-24: report notifications are sent as priority ones, and an open report gets a reminder by notification and email 12, 6, 2 and 1 hours before its 24 hours are up. A test report on dev and on UAT sent the alert and the 12-hour reminder. **Still needed:** a second admin with notifications on (1 of 4 on 2026-12-24).
- [x] **Dev app notifications:** Expo refused them, as the dev app had no Apple push key there. Linked 2026-12-24, and a test push was accepted.
- [x] **Repeat chat reports:** a message reported again after its report was closed opens it again, with its own reminders. On dev, UAT and live since 2026-12-24.
- [ ] **Time Sensitive report alerts:** in 1.0.1, which is with Apple. Everyone gets them, as 1.0.1 is the first public version.
- [ ] **News emails:** ✅ off until they say yes, asked in the welcome story (on live 2026-12-23, app update included).
- [ ] **The EU trader answer:** Apple has "not a trader" and Google has "trader" (both Leo's answers, 2026-12-23). Check with a solicitor, now that support payments are planned, and make them match.
- [ ] **Online Safety Act:** ✅ both assessments drafted (2026-12-23), kept outside this repo. **Leo** checks, completes and signs them, and registers with the National Crime Agency.
- [ ] **Guidelines:** add how to complain or appeal, and how child-abuse content is reported to the authorities. ✅ Wording drafted, waiting for Leo.
- [ ] **Privacy policy:** a link by the website's sign-up form, what stays after an account is deleted, the club's inbox, and how complaints are handled. ✅ Wording drafted, waiting for Leo.
- [x] Both stores’ review notes say support is paid for on the website from 1 January (2026-12-24). Both went with 1.0.1 on 2026-12-27.
- [x] Reports are kept when the person who made them leaves the club (on dev, UAT and live since 2026-12-24).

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
- ✅ **Two review accounts are on live** (2026-12-23), one each for Apple and Google: confirmed, not admins. Passwords set and typed into both stores the same day. ✅ Both have signed in to the live app and allowed notifications (seen 2026-12-24).
- [ ] **Apple 1.2:** ✅ the review notes say reports are acted on within 24 hours and give a contact address (2026-12-23). **Leo:** check someone reads the club's Gmail, where that address goes. Check that an admin is alerted when a report comes in: this needs a real (non-test) member to report something, as test members never alert anyone. ✅ Leo's phone has notifications on in the live app (2026-12-23). The other three admins still need to sign in to it and allow them.
- ✅ **App Store Connect forms** (2026-12-23, all seen saved): App Privacy published, review contact added, every country except China mainland, and **not a trader** in the EU (Leo's declaration: the nights make no money and the £4.99 only covers costs). The pictures, review sign-in and build 5 are in too, and it's with Apple.
- ✅ Play Console: Data safety answered and the content rating done (2026-12-23). ✅ Target audience (18+) and Sign-in details saved (2026-12-23).
- ✅ **Store listings** (2026-12-23): text, links, price and approved pictures are in both stores.
- ✅ **Both live app records exist:** App Store Connect (Apple ID number `6850910242`, App Information complete, bundle ID registered) and Play Console (made in November as a draft; its forms are all saved, 2026-12-23).
- ✅ App Store uploads use the key Expo has stored since October (2026-12-22). UAT build 7 went to TestFlight that way.
- ✅ **Production app builds** are made: iPhone build 5 and Android build 4 (2026-12-23). How, for the next ones: `mobile/package-lock.json` isn't in git, so Expo would pick newer package versions than the ones tested. Build from a clean worktree with the tested lockfile copied in, and an `.easignore` that is `.gitignore` without its `package-lock.json` line plus `mobile/.gitignore`'s lines.
- ✅ **Notifications in the live builds** (2026-12-23): `google-services.json` is in Expo's `production` environment, and the live iPhone app is linked to the same Apple notifications key as UAT. `credentials:configure-build` didn't link it, so check for it on any new app. Still to do: a real notification on a real phone.
- [ ] **Leo** still has to test a notification on an Android phone, with the live app closed. Every live build since build 4 has the live app's own Firebase project and notification key.
- ✅ **iPhone signing for the live app:** Leo signed in to Apple, and it's set up (2026-12-23).
- ✅ **Store uploads:** `submit.production` for iPhone is filled in (2026-12-23). Android goes up by hand until there's an upload key.
- ✅ **Play upload key for the UAT app** (Leo's OK, 2026-12-26): it works, and can only release test versions of the UAT app. The live app has none, so those builds still go up by hand.
- ✅ The lost key from 1 November is deleted (Leo's OK, 2026-12-26).
- ✅ The new key is saved in 1Password (2026-12-26).
- ✅ **The 14-day test with 12 people doesn't show** on the live app's Dashboard (2026-12-23).
- ✅ **Google Play account is an organisation** (Leo, 2026-12-22). Leo chose to send the live app before Google's suggested 72 hours were up.
- ✅ **Google child safety standards:** on the community guidelines page (`/guidelines#protecting-children`) since 2026-12-22, in Leo's approved wording.
- Everything to paste into both stores is in [STORE-RECORDS.md](STORE-RECORDS.md).
- ✅ **Production is up for the reviewers**, with "coming soon" on: the app's API, chat and the legal pages answer (2026-12-22). It has had the launch version since 2026-12-23.
- ✅ Submitted to both stores on 2026-12-23. Review over the holidays can take several days.

## Release (see the KB article for the steps)

- ✅ UAT is on its Worker (2026-12-22), and all four platforms were tested there that night.
- ✅ **Launch rehearsed on UAT** (2026-12-22): "coming soon" on, off by hand, and off by its own timer, checked as a visitor, member, admin and in the app. Visitors see a change within about 15 seconds, and the timer opened the site within 3 seconds of its time. Not covered: a member who isn't a beta tester (only test sites hold them back).
- ✅ The admin page now says only admins get in during "coming soon", and that the app isn't affected (2026-12-22; on live since 2026-12-23).
- ✅ **The new site is live behind "coming soon"** (2026-12-22, 12:06 UTC, Leo's go-ahead): Worker `mg-site` on www and the bare domain, the 20 waiting migrations run, live chat up, 134 members' profile photos moved off Cloudinary (0 failed). Everyone was signed out of the website once. The deploy doesn't launch the site: turning "coming soon" off (Admin, Security) does.
- ✅ **The four 2027 nights are published on live** (2026-12-22, 23:16), with their one-liners. February has 2 RSVPs (2026-12-24).
- [ ] **Leo:** covers for the four nights. None has one (checked again 2026-12-24), so the site borrows a photo and share cards are plain navy.
- ✅ Chat works on live: private messages have been sent there (2026-12-23). The community chat is empty on purpose, so nobody finds old messages at launch.
- [x] **Leo:** opened a past night's gallery on the live site, and the photos load. Done 2026-12-26.
- ✅ **The old copies of the site on Vercel are paused** (`mg-new`, `mg-uat`, `mg-dev`; 2026-12-22, Leo's go-ahead), and mcr.gent, which `mg-new` served, now redirects to www.
- ✅ `main` is the new site and prod deploys from it on Cloudflare; Vercel `mg-new` is disconnected from GitHub (2026-12-22, Leo's go-ahead).
- ✅ chat-prod on the VPS (`chat-prod` in `/opt/mg-chat/compose.yml`, same image as chat-uat). Read receipts count from 2026-12-22 on live. A stopped copy is on the N100 (`/opt/stacks/mg-chat-fallback`), checked the same day: same images and settings as live. It hasn't been started yet.
- ✅ Live failover drill for the database and every site (2026-12-22, 12:18 UTC, passed). Not covered: chat running from the N100 copy, and losing the VPS altogether.
- ✅ Uptime monitor deployed with the Cloudflare notes (2026-12-22).
- ✅ The uptime monitor checks the live chat too (2026-12-22).
- ✅ Production app builds with update signing (2026-12-23), and both have had app updates since. They had to be **new builds**: the links in our emails opening the app is a change to the native app, so no over-the-air update can add it, and existing test builds won't get updates made from this code.
- ✅ **Android's signing fingerprints**, so the links in our emails open the Android app: three each for UAT and live are in `lib/appLinks.js` and on the sites (2026-12-23). They aren't secret. iPhone needs nothing.
- [ ] **Try the links on real phones.** ✅ The website went out before the new builds, as it had to: phones read the site's link file when the app is installed or updated. Now tap a real confirm link and a night's link in Mail on an iPhone and in Gmail on Android. Every link to our own site in our emails goes to the app first (`lib/emailLinks.js`, addresses under `/go/`); other sites' links and pages the app doesn't have stay in the browser. A link opened inside another app's own browser may still show the website, which works too.

## Launch day, 1 January

- [ ] **Existing members confirm their email address** (Leo, 2026-12-22). 137 members would be asked (2026-12-24), as the email check marked them as confirmed without asking. **That includes both store review accounts:** run it after both apps are approved, or leave those two out, or the reviewers are locked out. Once the new code and its migrations are live, and before "coming soon" goes off: `node scripts/ask-to-confirm-email.mjs` on live says how many, `--yes` does it, `--undo --yes` lets everyone in if email breaks. Never on dev or UAT: they hold copies of real members and email them for real. Send one real confirmation email from live first.
- ✅ **The "what's new" story** is on live, website and app, with its database update (seen 2026-12-24): once per member, on whichever they open first. People who join on the new site get a welcome version instead.
- [x] **Reference photos squared on live** (2026-12-24): 133 of 134, and all 133 open. One circle couldn’t be found in its full photo, so it was left alone. The undo file is kept.
- [ ] **Support the club opens on launch day** (Leo, 2026-12-22): ✅ live Stripe keys on the prod Worker (2026-12-23), ✅ the `supporters` migration on live, then **Leo** pays, checks the badge, cancels and refunds himself. If it isn't ready, the story ends on the app. Before that:
  - [ ] **The new UK subscription rules start the same day** and cover contracts made from 1 January 2027 ([government guidance](https://www.gov.uk/government/publications/subscription-contracts), final version of 10 December 2026; a reading of it, not legal advice). Written on 2026-12-23: the key facts above the button and above Stripe's, the full terms on their own page and in an email after joining, an email when support is stopped or ends, a reminder every six months, and a full refund when someone stops in their first 14 days. Stripe's own button says "Pay and subscribe", which is clear enough. Still to do:
    - ✅ On dev since 2026-12-23 (`9e2e464`, Leo's OK). No database change. A test member joined and stopped there through Stripe's own messages, with a full refund.
    - ✅ Stripe's sandbox (2026-12-23): `invoice.upcoming` is on the webhook, and a test clock showed Stripe sending it 7 days before a payment, so that setting was already right. The dev website accepted it.
    - ✅ Stripe's live account (2026-12-23, Leo's OK): the webhook is made with all seven events, and "Upcoming renewal events" was already at 7 days. Without both, no reminder is ever sent, and a missing reminder breaks the rules.
    - [x] Stripe's own reminder email ("Send emails about upcoming renewals") is off on live since 2026-12-24, after Leo saw ours arrive in reports@. "Upcoming renewal events" stays at 7 days: our reminder needs it.
    - [ ] **Leo:** ask a solicitor and the accountant about the list in [SUPPORT-LEGAL-CHECKS.md](SUPPORT-LEGAL-CHECKS.md).
    - [ ] **Leo, from launch on:** when someone asks to stop by email, end it in Stripe within three working days; our email about it then goes by itself. If they wrote in their first 14 days but you end it after, refund them in Stripe yourself. Reply to complaints within five working days.
  - ✅ On for UAT with Stripe's sandbox and the limited key (2026-12-23, Leo's OK): joining, changing, cancelling, refunds and Stripe's own messages all tested there.
  - ✅ Live: all three Stripe settings are secrets on the Worker (2026-12-23, 18:48), so don't add the publishable key to `wrangler.jsonc` as well. Only admins reach the page while "coming soon" is on. Nobody has paid on live yet (2026-12-24). After any deploy, **wait about five minutes before a payment:** for half a minute after UAT's, some of Stripe's messages still reached the old copy. Stripe sends those again by itself.
  - ✅ **Limited Stripe keys** (2026-12-23): the sandbox one passed every call the site makes, custom amounts and refunds included, with six permissions on Write (Customers, Checkout Sessions, Subscriptions, Invoices, Charges and Refunds, Customer Portal) and the rest on None. Leo made the live one; it was checked by reading only, so its Write settings are first used when Leo pays. The sandbox one is on UAT and the live one on live.
  - ✅ Live card retries are two weeks (up to 8 tries), then cancel, as the page says; one subscription per customer is on (seen 2026-12-23).
  - ✅ The live webhook, `MG live website` (2026-12-23). The live site answers it since that evening.
  - ✅ The live webhook's signing secret is in 1Password (2026-12-23): `Stripe Live API Key`, field `webhook_signing_secret`. It's on the live Worker as `STRIPE_WEBHOOK_SECRET`.
  - [ ] Cancelling on Stripe's own page turned off.
- [ ] **Launch emails:** ✅ since the evening of 2026-12-24 news, account emails and club alerts go through Amazon SES on all three websites, with MXroute as the fallback for account emails and alerts. ✅ The privacy policy says so too. Before that: the plan to send through Cloudflare is stuck, as Cloudflare refuses every send in the trial. A support ticket is drafted for **Leo** to open. Until it works the site sends through MXroute, as now, which is fine for confirming addresses. MXroute bans marketing email and Cloudflare says its service is for transactional email only, so **Leo** decides how any news to all members goes out. MXroute says one of its servers is having trouble, without saying which: check it isn't ours before launch day's emails.

## After launch

- [x] **Counting the live apps:** on since 2026-12-24, 22:00 (Leo), for the website and the apps. 1.0.0 got the **Share app statistics** switch as an app update.
- [x] **Apple's privacy answers list app counting** (2026-12-24, published; `STORE-RECORDS.md` 2.6).
- [x] **Google's Data safety lists app counting:** sent with 1.0.1 (2026-12-27).
- [ ] **1.0.1 is with both stores** (2026-12-27): iPhone build 9 at 12:48, Android build 12 at 14:39, both made from `app-1.0.1-next` `ad62245`.
  - **Leo, 2026-12-26: 1.0.1 is the first public version, with everything in it. Nobody downloads the app before Leo decides to launch, which can be later than 1 January.** Launch once both are approved and Leo says so. If it isn't 1 January, change that date in both lists and check the papers' dates.
  - [ ] It went for review before being tried on real phones. Leo tries it: sign in, a message, a notification with the app closed, and the **Share app statistics** switch in Profile. It can be taken out of review if something's wrong.
  - [ ] **When Google approves 1.0.1, check "Changes ready to publish" shows 12 (1.0.1) and not 4 (1.0.0)** before anyone publishes. Google's help doesn't say whether the new one takes the old one's place.
  - Until launch, app updates for 1.0.1 have to be published from `app-1.0.1-next`, not from `dev`.
  - [ ] After both stores approve: change both review accounts' passwords, and merge `app-1.0.1-next` into `dev`.
  - **UAT first (Leo, 2026-12-26):** when the changes are ready they go to UAT, with new UAT builds on TestFlight and Google Play's closed testing for Leo to try. Same app as 1.0.1, so it's the test of what goes to the stores.
    - [x] Short guidelines on UAT (`55629be`), and UAT builds of 1.0.1 made from them (2026-12-26): iPhone build 10 on TestFlight, Android build 8 sent to closed testing, waiting for Google's check.
    - [ ] Leo tries both on real phones. Then add iPhone build 10 to the outside testers group (Apple checks it first).
    - [x] Time Sensitive Notifications on for the UAT app at Apple (Leo's OK, 2026-12-26). Its old signing profile no longer works: the next UAT iPhone build makes a new one.
    - [x] Gallery photos: people keep their photos and let the club use them, with credit. On live since 27 December.
    - [ ] A solicitor still checks the gallery photo wording. Leo put it live first (2026-12-27); change it if they ask.
    - [x] Two of the three newer safety changes on UAT, website and app (2026-12-27): "This was a mistake" for a locked photo, and report alerts that say the reason but not the note. The backups wording is there too.
    - [x] Those two and the backups wording on live (Leo's yes, 2026-12-27).
    - [x] The third on UAT, website and app (2026-12-27): when someone says they're under 18, they're hidden and blocked while an admin checks, admins get an alert, and there's an Unblock button. Leo tried it on UAT with a real alert, and it all worked.
    - [x] That one on live too (Leo's yes, 2026-12-27).
    - [ ] Expo packages: 18 brought up to date in a trial copy of 1.0.1 (2026-12-26). All app tests and Expo's 20 health checks pass, and both apps bundle. Both native builds were made with them the same day. Not on `dev`, or app updates stop reaching the apps already out.
  - No release notes in either store: it's the first public version.
- [ ] Decide when to stop copying profile photos from UAT to live. It's there for the testing period.
- [x] **Website packages updated**, on dev, UAT and live since 2026-12-24. No security notices left (27 before). Next 16, Prisma 7 and ESLint 9 are separate jobs for after launch.
- [x] **Reports stay when the member who made them leaves**, without their name: on dev, UAT and live since 2026-12-24, with a line in the privacy policy.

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
