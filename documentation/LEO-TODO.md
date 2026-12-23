# Leo's to-do for launch

Written 2026-12-22, last updated on 2026-12-23 after the overnight release. Only the things **you** have to do, in the order to do them. Everything else is in [LAUNCH-TODO.md](LAUNCH-TODO.md), and the text to paste into both stores is in [STORE-RECORDS.md](STORE-RECORDS.md).

Never paste a password or secret key into a chat. Save it in 1Password and say it's there.

| When | What |
|---|---|
| **Now to 24 December** | Steps 1 to 8 |
| **From 26 December** | Step 9: finish Google Play |
| **By 27 December** | Step 10: decisions from the readiness check |
| **28 December** | Steps 11 and 12: the live app on your phone, and the review account |
| **29 December** | Step 13: submit |
| **1 January** | Step 14: launch |

---

## Now to 24 December

### 1. Let the live apps be built (do this first)

The live website is up to date and the test apps are built. The two live apps each need one thing from you.

**Android: the notifications file**

- [ ] `google-services.json` is in **Downloads** on your **MacBook Air** (downloaded 2026-12-23). AirDrop it to the Mac mini.
- [ ] Tell Claude it's there. Claude puts it in Expo and builds the app.

**iPhone: sign in to Apple once**

- [ ] On the Mac mini, open Terminal and run these two lines:

```bash
cd /Volumes/externalMac/Dev/Manchester-Gents-Site/mobile
```

```bash
npx eas-cli@latest credentials:configure-build -p ios -e production
```

- [ ] Sign in with your Apple account when it asks, and say yes to it making the certificate, the profile and the notifications key. They're kept in your Expo account.
- [ ] Tell Claude it's done, and Claude builds the app.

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
- [ ] **Look through the screenshots** in `documentation/store-screenshots/` and say yes or what to change. The covers in them are AI-made stand-ins, and some gallery photos show people holding drinks, which Apple might question.
- [ ] Upload them, or ask Claude to, once you've said yes.

### 3. Make the Stripe test key

This tests the limited key before you make the real one.

- [ ] In Stripe, switch to the **Manchester Gents sandbox**.
- [ ] Open **Developers**, **API keys**, and create a key with **custom permissions**. Name it `Manchester Gents website test`.
- [ ] Set these, and leave the rest on **None**. The names may differ slightly:

| Permission | Set to |
|---|---|
| Checkout Sessions | Write |
| Customers | Write |
| Subscriptions | Write |
| Customer portal | Write |
| Charges (refunds) | Write |
| Prices (may say Plans) | Write |
| **Invoices** | **Write** |
| Invoice payments (if it's listed) | Read |
| Products | Read |

- [ ] Save it in 1Password, **Homelab API Keys**, as a **new** item called `Stripe Sandbox Limited Key`. Don't replace `Stripe Sandbox API Key`.
- [ ] Tell Claude it's there, so refunds and custom amounts can be tested.
- [ ] Say yes to Claude changing two settings in the sandbox: the `invoice.upcoming` message, and "Upcoming renewal events" at 7 days. **Without both, the six-month reminders the new rules need are never sent.** The live account needs the same before launch.
- [ ] **Wait for Claude to say it passed**, then make the live key the same way in the **live** account. Call it `Stripe Live API Key`, and save the `pk_live_` key with it. Stripe shows a live key only once.

### 4. Support the club: check the page and the rules

New UK subscription rules start on 1 January.

- [x] Mock-ups agreed, and the new page is on the dev website. Done 2026-12-23.
- [ ] Join and cancel once on [dev](https://dev.manchestergents.com/support-the-club) as yourself, with Stripe's test card, and check the emails arrive.
- [ ] Send the questions in [SUPPORT-LEGAL-CHECKS.md](SUPPORT-LEGAL-CHECKS.md) to a solicitor and your accountant. Include the EU trader answer you gave Apple.

### 5. Get the live site ready

Sign in at <https://www.manchestergents.com/login?admin=1>.

- [ ] **Covers:** open Admin, **Nights**, then **Edit** on a 2027 night (its **Details** tab). Under **Choose a photo**, pick one and press **Save changes**. Do all four. To use your own picture, upload it on the night's **Sharing** tab first.
- [ ] **Chat:** open **Chat** from the menu, go to the community chat and send a message. Nobody has sent one on live yet.
- [ ] **Gallery:** open a past night and check its photos load.

### 6. Start the Google Play app

Your organisation account is done. Google asks for 72 hours after the change before you submit a new app, so fill things in now but **don't send it for review before 26 December**.

- [ ] In [Play Console](https://play.google.com/console), choose **Create app** and use section 3.1.
- [ ] Look at the new app's **Dashboard**. If it asks for 12 testers for 14 days, tell Claude: Android then can't be public on 1 January.
- [ ] Fill in the store listing, the app content forms and Data safety: sections 3.2 to 3.4.
- [ ] Make the new upload key: section 5. Save it in 1Password, **Homelab API Keys**, delete the download, and tell Claude.

### 7. Copy the test app's Android fingerprint

It lets links in our emails open the Android app.

- [ ] In Play Console, open the **UAT** app, then **Test and release**, **App integrity**, **App signing**.
- [ ] Copy the **SHA-256 certificate fingerprint** and send it to Claude. It isn't secret.

### 8. Emails

- [ ] **Open the Cloudflare support ticket.** It's already written, in `~/Library/Application Support/Claude/side-session-notes/local_2e22198e-ab06-40cf-aba5-bd95315eca35/cloudflare-support-ticket.md`. This doesn't hold up launch, as emails go out through MXroute until it's fixed.
- [ ] **Check someone reads the club's Gmail every day.** Everything sent to hello@, privacy@ and any other @manchestergents.com address goes there. That's the contact address in both stores, and we promise to act on reports within 24 hours.
- [ ] **Try the "Open the app" bar:** on your iPhone, send yourself `https://dev.manchestergents.com/go/events` and tap it in Spark. If a browser opens, tap **Open the app** at the top.
- [ ] **Decide how news reaches all members.** MXroute bans marketing email and Cloudflare is for account emails only. The simplest for now is Instagram and the community chat.

**Any time:** two temporary copies of the site can go in the Bin, `mg-bar-tmp` and `mg-store-shots-tmp` (4.4 GB), both at the top of the external drive.

**When it arrives:** check the ICO confirmation names **PinstripeHQ Ltd** and the registered office in the privacy policy, and keep the registration number.

---

## From 26 December

### 9. Finish Google Play

- [ ] Get the live app's `.aab` file from Claude once it's built, and add it to an **internal testing** release. Google needs the first one uploaded by hand.
- [ ] Copy the **live** app's fingerprint, as in step 7, and send it to Claude. It may only appear after that upload. The live site has to be updated again before Android links work.

---

## By 27 December

### 10. Decisions from the readiness check

The release itself is done: UAT and live were updated on 2026-12-23, with "coming soon" still on. A check of what's left found these. It's an informed reading, not legal advice.

- [ ] **News emails:** say yes to a tick box at sign-up, left empty, and to no news emails for existing members until they opt in. Today they're on unless someone turns them off, which UK email rules may not allow.
- [ ] **Reports:** say whether they should also be emailed to the club's inbox. Today they only send a notification.
- [ ] **EU trader answer:** ask the solicitor whether "not a trader" still holds with the £4.99 support coming. Until you know, you could offer the app in the UK only.
- [ ] **Online Safety Act:** two short written assessments are needed, on illegal content and on children's access. Ask Claude for drafts, then check them.
- [ ] **Guidelines and privacy policy:** say yes to Claude drafting the missing parts (complaints and appeals, reporting child-abuse content, what stays after someone deletes their account).
- [ ] **The code on GitHub is public.** Decide whether to make it private.

---

## 28 December

### 11. Put the live app on your phone

- [ ] Install it from TestFlight and sign in with your own account.
- [ ] Say yes when it asks to send notifications. **At least two admins need this**, so a report always reaches someone's phone.
- [ ] Check it with a second person: send each other a message and see that the notification arrives.
- [ ] Tap a link in a real email from the live site and check that it opens the app.

### 12. Make the review account, in the live app

Apple and Google sign in with this. **It has to be made in the app:** the website can't take the sign-up photo while "coming soon" is on.

- [ ] Sign out, then join as `Alex Review` with `review@manchestergents.com`. Its emails arrive in the club's Gmail. Use a photo that isn't a real member.
- [ ] Open the email and confirm the address. **Don't skip this:** on launch day, members who haven't confirmed are asked to before they get in, and that would stop the reviewer.
- [ ] Say it's coming to the February night, so its chat is open.
- [ ] Save the password in 1Password, then type the details into App Store Connect (App Review information) and Play Console (App access).
- [ ] Don't make it an admin. Tell the other admins what it is.

---

## 29 December

### 13. Submit

- [ ] **App Store:** choose the build, check it says **Manually release**, and submit.
- [ ] **Google Play:** if the Dashboard allows it, send it for review, with publishing set to wait for you.
- [ ] Watch your email. Apple or Google may ask a question, and a quick answer keeps it moving.

---

## 1 January

### 14. Launch

Claude does the technical parts with your yes. Yours are:

- [ ] **Support the club:** pay with your own card, check your badge, cancel, then refund yourself in Stripe.
- [ ] Say yes to asking existing members to confirm their email address. Send yourself one first and check it arrives.
- [ ] Turn "coming soon" off: Admin, **Settings**, then switch off **Coming-soon page** under **Who can get in**.
- [ ] Press **Release** in App Store Connect, and publish in Play Console if Google has approved it.
- [ ] Post on Instagram.
