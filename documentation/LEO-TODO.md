# Leo's to-do for launch

Written 2026-12-22, last updated on 2027-01-01. Only the things **you** have to do, in the order to do them. Everything else is in [LAUNCH-TODO.md](LAUNCH-TODO.md), and the text to paste into both stores is in [STORE-RECORDS.md](STORE-RECORDS.md).

Never paste a password or secret key into a chat. Save it in 1Password and say it's there.

**Not launched yet (1 January, 22:00): "coming soon" is still on. Apple has approved 1.0.1; Google is still reviewing it.** These are what's left, most important first:

| When | What |
|---|---|
| **Now** | Get a second admin's notifications on (step 11). On 26 December only your phone gets alerts |
| **Before launch** | Covers for the four nights: none has one yet (step 5) |
| **Before launch** | The live apps on real phones (step 11), and pay the £4.99 once (step 14) |
| **Before launch** | Solicitor and accountant questions (steps 4 and 10) |
| **Now** | Sign in on the live website and app, answer the two questions and look round |
| **Before launch** | Ask another admin to stand in for you if you can't be reached (step 10) |
| **Until Google approves** | Watch for emails from Google about 1.0.1 (step 13). Apple has approved it |
| **Launch day, when you choose** | Step 14: launch |
| **New year** | Register with the National Crime Agency, and the other admins agree their pages (step 10) |

---

## Now to 24 December

### 0. Testing on UAT

- [x] Today's two chat safety changes are on the dev website and on GitHub's `dev`. Done 2026-12-23.
- [x] UAT's support setting is on GitHub's `uat` branch. Done 2026-12-23.
- [ ] **Stop adding features, from today.** Visit counting went live on 24 December. Both apps are being reviewed, and a change to the app itself would mean new builds and starting the reviews again.
- [x] The chat safety changes are on UAT: website, chat server and an app update. Tested there. Done 2026-12-23.
- [x] The chat safety changes are on live too: no photos in private chats, and a reported photo is hidden at once. "Coming soon" is still on. Done 2026-12-23.
- [x] The live apps are rebuilt with the chat safety changes: iPhone build 5 and Android build 3. Done 2026-12-23. The iPhone one is on TestFlight and the Android one on internal testing.
- [x] Decided: members do the final testing on **UAT**, not live, so nobody finds old messages when they join on 1 January. 2026-12-23.
- [x] Beta testers page made, on dev and UAT: testers get install steps, a list of things to try, and a way to tell us what's wrong. Done 2026-12-23.
- [x] UAT apps ready: iPhone build 8 on TestFlight, and Android build 5 on Google Play's internal testing. Done 2026-12-23.
- [x] First two testers invited, both admins. Done 2026-12-23. Three things ticked and no feedback yet (2026-12-24).
- [x] The Android test app has been opened on your phone, and its notifications arrive. Done 2026-12-23.
- [ ] **Invite the testers:** on UAT, open Admin, **Beta testers**, and choose them. They're approved straight away and get an email with a link to their page. It works for members and for people who haven't joined.
  They'll see copies of real members' profiles, so only invite people you'd be happy to have in the club.
- [ ] **Add each Android tester to Google Play.** They type their Google account on their page and you get an email. Add that account to **MCR Gents UAT Testers** in Play Console (**Closed testing**, **Alpha**, **Testers**), then press **Added** in Admin, **Beta testers**, which emails them the link. Google has approved this app, so it shows its real name.
- [ ] **Check uat@manchestergents.com reaches you.** Feedback goes there, and two test messages were sent to it on 2026-12-23.
- [ ] **During testing, don't send announcements from UAT's admin pages:** they go to real members' inboxes. Tester invitations are fine.
- [x] No reports are open on UAT. Checked 2026-12-24.

### 1. Let the live apps be built

- [x] **Android:** the live app is built (version 1.0.0, build 3). It's in Downloads as `MCR-Gents-live-1.0.0-build-3.aab`. Ignore the build 2 file there. Done 2026-12-23.
- [x] **iPhone:** signed in to Apple. The live app is built (version 1.0.0, build 5), and its notifications key is linked. Done 2026-12-23. It's on TestFlight.
- [x] **Apple's device pictures:** opened, and the App Store posters are made (2026-12-23).
- [x] Posters approved. Done 2026-12-23.

### 2. Fill in the App Store forms

- [x] The app's record in App Store Connect: Apple ID number `6850910242`. Done 2026-12-23.
- [x] App information: name, subtitle and categories. Done 2026-12-23.
- [x] Content rights: "Yes, and I have the necessary rights". Done 2026-12-23.
- [x] Price and countries: free, in every country except China mainland (174). Done 2026-12-23.
- [x] EU trader status: **not a trader**. Done 2026-12-23. Keep simple records showing the £4.99 only covers running costs, and change the answer if the club starts making a profit.
- [x] China mainland unticked, so its extra forms aren't needed. Done 2026-12-23.
- [x] Description, keywords, links and manual release. Done 2026-12-23.
- [x] Age rating: 18+. Done 2026-12-23.
- [x] App Privacy: answered and published. Done 2026-12-23.
- [x] Review notes. Done 2026-12-23.
- [x] Review contact. Done 2026-12-23. The sign-in details wait for step 12.
- [x] Screenshots taken: 8 screens each for iPhone, iPad, iPhone Duo and Android. Done 2026-12-23.
- [x] Everything uploaded: 8 posters each for iPhone (two sizes), iPad and iPhone Duo (open and closed mixed), plus Apple's new header and search pictures. Done 2026-12-23. Some gallery photos show people holding drinks, which Apple might question.
- [x] **Seller name:** Apple changed the account to **PinstripeHQ Ltd**, with the same apps and testers. Done 2026-12-23. Apple's copy of the address has a typo ("ONCASTER ROAD"): ask them to correct it when you can.
- [x] New App Store search picture uploaded: the three devices, with "Four nights a year. Dress for it." Done 2026-12-23. The other options are in `documentation/store-posters/search-options/`.

### 3. Stripe keys

- [x] Limited test key made in the sandbox, saved as `Stripe Sandbox Limited Key`. Done 2026-12-23.
- [x] Tested and passed, including custom amounts and a full refund. Done 2026-12-23. It needs only these six permissions, all on **Write**, with everything else on **None**: Customers, Checkout Sessions, Subscriptions, Invoices, Charges and Refunds, Customer Portal.
- [x] Live key made and saved as `Stripe Live API Key`, with its publishable key. Done 2026-12-23. Checked without changing anything: both keys are from the same live account, and the secret one can't see the balance, payouts, webhooks or events. On the live site since that evening.
- [x] Sandbox ready for the six-month reminders. Done 2026-12-23: the `invoice.upcoming` message is on, and Stripe was already sending it 7 days ahead.
- [x] The same in the live account. Done 2026-12-23: its webhook is made with all seven messages, and it was already at 7 days.
- [x] Live webhook's signing secret saved in 1Password, with the `Stripe Live API Key`. Done 2026-12-23.

### 4. Support the club: check the page and the rules

New UK subscription rules start on 1 January.

- [x] Mock-ups agreed, and the new page is on the dev website. Done 2026-12-23.
- [x] Paid on dev with Stripe's test card, and our emails arrived. Done 2026-12-23. Stripe sends no receipts for test payments; on live they're switched on.
- [x] On for UAT with Stripe's sandbox, and tested there. Done 2026-12-23. Look at it at <https://uat.manchestergents.com/support-the-club>.
- [ ] Send the questions in [SUPPORT-LEGAL-CHECKS.md](SUPPORT-LEGAL-CHECKS.md) to a solicitor and your accountant. Include the EU trader answer you gave Apple. Ask them to check the new wording about using gallery photos too, especially when someone adds photos for someone else.

### 5. Get the live site ready

Sign in at <https://www.manchestergents.com/login?admin=1>. Covers still need doing (checked 2026-12-26).

- [ ] **Covers:** open Admin, **Nights**, then **Edit** on a 2027 night (its **Details** tab). Under **Choose a photo**, pick one and press **Save changes**. Do all four. To use your own picture, upload it on the night's **Sharing** tab first.
- [x] **Chat:** private messages work on live. Done 2026-12-23. Leave the community chat empty until launch, as you decided.
- [x] **Gallery:** a past night's photos load on the live site. Done 2026-12-26.

### 6. Start the Google Play app

Your organisation account is done. Google suggests waiting 72 hours after the change before you submit a new app. You chose to send it on 23 December anyway, after the test app was approved.

- [x] The live app was already in Play Console, made in November as a draft. Found 2026-12-23.
- [x] Its Dashboard doesn't ask for 12 testers, so Android can still make 1 January. Checked 2026-12-23.
- [x] Store listing filled in and saved as a draft: name, descriptions, icon, banner and 8 posters. The test app has the same. Done 2026-12-23.
- [x] Google's AI question answered in both apps: the 8 posters are labelled, the icon and banner aren't. Done 2026-12-23.
- [x] **Trader status** for the live app: **yes, a trader**. Done 2026-12-23. This differs from the "not a trader" you gave Apple, so settle one answer with the solicitor (step 10).
- [x] The live app's other forms: category, contact details, countries (everywhere except China), privacy, ads, content rating (12+ or Teen in most places), child safety, health, finance, government and advertising ID. Done 2026-12-23.
- [x] Data safety: every question answered and saved. Done 2026-12-23.
- [x] **Sign-in details** and **Target audience** (18 and over only). Done 2026-12-23. All 12 of Google's forms are now saved.
- [ ] **Test app, only if you ever open it to the public on Android:** answer **Location permissions** and **Trader status** first, and check that the question about photo access has gone. Internal testing doesn't need them.
- ✅ **Upload key** (2026-12-26): made, working and saved in 1Password, so Claude can upload UAT builds. The lost one from 1 November is deleted. The live app has no key yet, so you still drag those builds in.

### 7. Copy the test app's Android fingerprint

It lets links in our emails open the Android app.

- [x] Claude copied it from Play Console. Done 2026-12-23. On UAT since that evening.

### 8. Emails

- [ ] **Open the Cloudflare support ticket.** It's already written, in `~/Library/Application Support/Claude/side-session-notes/local_2e22198e-ab06-40cf-aba5-bd95315eca35/cloudflare-support-ticket.md`. This doesn't hold up launch: since 2026-12-24 emails go out through Amazon, so the ticket may no longer be needed.
- [ ] **Check someone reads the club's Gmail every day.** Everything sent to hello@, privacy@ and any other @manchestergents.com address goes there. That's the contact address in both stores, and we promise to act on reports within 24 hours.
- [ ] **Try the "Open the app" bar:** on your iPhone, send yourself `https://dev.manchestergents.com/go/events` and tap it in Spark. If a browser opens, tap **Open the app** at the top.
- [x] **How news reaches members:** by email through Amazon SES, to members who said yes to news (live since 2026-12-24). Around New Year, check that "Authorization Pending" has gone from the bank account in AWS billing.
- [ ] **Try an iPhone photo:** in Safari on your iPhone, signed in on dev, add a reference photo. It has only been tried in Chrome on the Mac.

**Any time:** the old `MCR-Gents-live-1.0.0` files in Downloads can go in the Bin. So can three temporary copies of the site, all at the top of the external drive: `mg-bar-tmp` (1.4 GB), `mg-store-shots-tmp` (4.4 GB) and `mg-uat-support-tmp` (1.8 GB).

**When it arrives:** check the ICO confirmation names **PinstripeHQ Ltd** and the registered office in the privacy policy, and keep the registration number.

---

## Done early, on 23 December

### 9. Finish Google Play

- [x] The live Android app is on Google Play's internal testing, for your two Google accounts only. Done 2026-12-23 at 19:10.
- [x] Google's question about precise location is answered and saved. Done 2026-12-23.
- [x] **Managed publishing** is on, so you choose the day the app goes public. Done 2026-12-23.
- [x] The production release is made. Done 2026-12-23. Build 4 replaced build 3 that evening, on internal testing too: it has the live app's own notification key and the real icon.
- [x] Claude copied the **live** app's fingerprints. Done 2026-12-23. On live since that evening.

---

## By 27 December

### 10. Decisions from the readiness check

The release itself is done: UAT and live were updated on 2026-12-23, with "coming soon" still on. A check of what's left found these. It's an informed reading, not legal advice.

- [x] **News emails:** the welcome story asks, and they're off for everyone until they say yes. On live since 2026-12-23.
- [x] **Reports** are also emailed to reports@manchestergents.com. On live since 2026-12-23, and a test email to that address reached you on 2026-12-24.
- [ ] **EU trader answer:** you told Apple "not a trader" and Google "trader". Ask the solicitor which is right with the £4.99 support coming, then make both match.
- [x] **Online Safety Act:** the two assessments are finished and approved by you, 2026-12-25. The live release was done on 27 December; the last dates get filled in after the board review.
- [ ] **Ask another admin** to stand in for you when you can't be reached for more than a day.
- [ ] **Register with the National Crime Agency, in the new year.** Since April 2026 a service like this must report child abuse content to it, and has to register before the first report. It's at <https://www.uk-child-sexual-abuse-industry-reporting.gov.uk/home>.
- [x] **Guidelines and privacy policy:** on live since 27 December, with your OK.
- [ ] **The code on GitHub is public.** Decide whether to make it private.

---

## 28 December

### 11. Put the live app on your phone

- [x] The live iPhone app is on your phone, signed in as you, with notifications on. Done 2026-12-23.
- [ ] **Get a second admin's notifications on.** Add them to TestFlight for **Manchester Gents**, then they sign in and say yes to notifications. For now a report reaches only your phone.
- [x] The report on live from 23 December is closed. Checked 2026-12-24.
- [x] Report reminders and priority alerts are on dev, UAT and live. Done 2026-12-24.
- [ ] **Check the test alerts arrived:** four emails to reports@ from 24 December, about 13:20 to 13:32 (two say DEV test site, two say UAT test site), and two notifications in the UAT app.
- [ ] **Android:** install the live app from internal testing (1.0.1, build 12, since 2026-12-27: the same one Google is reviewing), close the app fully, and have someone send you a message. No live Android notification has been seen arriving yet.
- [ ] When the next app update goes out, try **Reopen now** and **Later** on its pop-up.
- [ ] Check it with a second person: send each other a message and see that the notification arrives.
- [ ] Tap a link in a real email from the live site and check that it opens the app.

### 12. Finish the review accounts

- [x] Two members made on live, `iOS Review` for Apple and `Android Review` for Google. Done 2026-12-23. Already confirmed, not admins, and ordinary members otherwise. Their addresses are in the private notes, not here, as this repo is public.
- [x] Both passwords set by Leo. Done 2026-12-23. If you're ever stuck signed in as one of them, sign out at <https://www.manchestergents.com/api/auth/signout>.
- [ ] Sign yourself back in at <https://www.manchestergents.com/login?admin=1>, and tell the other admins what the two accounts are.
- [x] Both have signed in to the live app. Seen 2026-12-24. Leave them, their passwords and their private chat alone until both apps are approved.
- [x] iOS account's details typed into App Store Connect. Done 2026-12-23.
- [ ] Save both review passwords in 1Password.
- [x] Google's **Sign-in details**. Done 2026-12-23.
- [x] **Target audience** and the final save on **Data safety**. Done 2026-12-23.

---

## Done early, on 23 December (watch until launch)

### 13. Submit

- [x] **App Store:** 1.0.1 (build 9) sent on 2026-12-27 at 12:48, with manual release. Approved (seen 2027-01-01), not released. **Don't press Release until you've decided to launch.**
- [x] **Google Play:** 1.0.1 (build 12) sent on 2026-12-27 at 14:39. Still in review on 2027-01-01. **Don't press "Publish 12 changes":** that's still the old 1.0.0.
- [ ] Try 1.0.1 (build 9) on your iPhone from TestFlight. It went for review before anyone tried it on a phone.
- [ ] Once both stores approve, change both review accounts' passwords.
- [ ] Watch your email. Apple or Google may ask a question, and a quick answer keeps it moving.

---

## 1 January

### 14. Launch

Claude does the technical parts with your yes. Yours are:

- [ ] **Support the club:** pay with your own card, check your badge, cancel, then refund yourself in Stripe. The live payment keys went in on 2026-12-23, so you can do this now, signed in as an admin.
- [ ] Say yes to asking existing members to confirm their email address. Send yourself one first and check it arrives. Claude leaves the two review accounts out if a store is still reviewing.
- [ ] Turn "coming soon" off: Admin, **Settings**, then switch off **Coming-soon page** under **Who can get in**.
- [ ] Press **Release** in App Store Connect, and publish in Play Console, once both have approved 1.0.1. Claude checks first that Google's list shows 1.0.1, not 1.0.0.
- [ ] Post on Instagram.
