# Store records: App Store and Google Play

Written 2026-12-22 for the 1 January 2027 launch. Everything here is ready to copy and paste. **[Square brackets]** are for Leo to fill in.

These are the records for the real app, `com.manchestergents.app`. The test app (`com.manchestergents.app.uat`) already has its own.

---

## 1. Two things that decide the dates

### Google: the 14-day test rule

If your Play Console account is a **personal** one made **after 13 November 2023**, Google won't let the app go public until **at least 12 people** have been in a closed test for **14 days in a row**. You then apply for access, which usually takes up to 7 more days.

- Starting today, that means about **12 January** at the earliest.
- **Check first:** Play Console → your app's Dashboard. If it says "Apply for production" or asks for 12 testers, the rule applies. Organisation accounts and older personal accounts skip it.
- **PinstripeHQ Ltd owns the app, so an organisation account fits**, and it skips this rule. Google asks for the company's D-U-N-S number (free from Dun & Bradstreet, but it can take up to 30 days if the company doesn't have one yet). If your account is already an organisation one, there's nothing to do.
- If it applies: launch the website and iPhone app on 1 January, and Android after that.

### Production has to be up before the review, not on 1 January

Apple and Google sign in to the real app, and that uses the live website and live chat. So production needs deploying **before** you submit.

- This doesn't launch the site early. Production's "coming soon" switch (Admin → Security) is on with no end date, and it stays on after the deploy.
- While it's on, the app, the privacy policy and the delete-account page still work. Today's live site sends all of them to the coming soon page, and both stores check those pages.

| When | What |
|---|---|
| By 28 December | Production website, database update and chat are up, with "coming soon" still on |
| 28 December | Build the production app, set the review accounts' passwords |
| 29 December | Submit to both stores, set to **release by hand** |
| 1 January | Turn "coming soon" off, press Release in both stores |

---

## 2. App Store Connect

### 2.1 Create the app

App Store Connect → Apps → **+** → New App

| Field | Value |
|---|---|
| Platform | iOS |
| Name | `Manchester Gents` |
| Primary language | English (U.K.) |
| Bundle ID | `com.manchestergents.app` (if it isn't listed, ask Claude to register it) |
| SKU | `mcrgents-prod` |
| User access | Full access |

**Done 2026-12-23.** The Apple ID number is `6850910242`. Uploads need it (`submit.production` in `mobile/eas.json`).

If "Manchester Gents" is taken, use `Manchester Gents Social`.

**Whose name shows:** the store page names the owner of the developer account as the seller. A personal account shows your own name; an organisation account shows PinstripeHQ Ltd, which matches the privacy policy. Changing over needs the company's D-U-N-S number and can take a while, so it doesn't have to hold up the launch.

### 2.2 App information

| Field | Value |
|---|---|
| Subtitle (30 characters at most) | `A quarterly suited social` |
| Primary category | Social Networking |
| Secondary category | Lifestyle |
| Content rights | Yes, it contains, shows, or accesses third-party content, and I have the necessary rights |
| Privacy policy URL | `https://www.manchestergents.com/privacy` |
| Privacy choices URL (optional) | `https://www.manchestergents.com/delete-account` |

**Content rights:** the answer is Yes because a link sent in a chat shows a card with the other website's picture, title and description. Leo confirmed it, and it was saved on 2026-12-23.

### 2.3 Pricing and availability

- **Price:** Free. No in-app purchases.
- **Countries:** **all except China mainland (174)** (Leo's choice, 2026-12-23). Price and countries are saved.
- **EU:** Leo declared **not a trader** (App Compliance → Digital Services Act, 2026-12-23), because the nights make no money and the £4.99 only covers costs. Change it if that stops being true.
- **China mainland:** left out, because it needs a security assessment, an AI-generated content statement and an ICP filing number. App Compliance still listed the first two as "Missing Info" just after it was unticked.

### 2.4 Version page

**Saved 2026-12-23**, with the review notes in 2.7. **1.0.1 (build 9) sent for review 2026-12-27, 12:48,** in place of 1.0.0, whose release was cancelled just before. The description's reporting line and the notes changed with it. There's no "What's New" box, as no version has been released yet.

**Promotional text** (170 at most; you can change it any time without a review)

```
The 2027 nights are here. See who's coming, say hello in the chat before you arrive, and find yourself in the photos afterwards.
```

**Description**

```
Manchester Gents is a quarterly suited social. Put on something you feel good in, meet a room of friendly gents, and have a good night out.

The app is for members. It keeps everything about our nights in one place.

NIGHTS
• See what's coming up and say you're coming
• Join the waiting list if a night is full
• Add the date to your calendar

CHAT
• Each night has its own chat, so you know a few names before you arrive
• Message other members directly, or start a group
• Mention someone, reply, react and search
• Mute any chat you like

PHOTOS
• Browse the gallery after each night
• Save photos to your phone and add your own

MEMBERS
• Put names to faces
• Share as much or as little on your profile as you want

LOOKING AFTER EACH OTHER
• Report a message, photo or profile. We aim to look within 24 hours, and always within 48
• Block anyone, any time
• Members-only galleries, and we take down any photo of you if you ask

New here? You can join in the app. Manchester Gents is for adults aged 18 and over.
```

**Keywords** (100 at most, no spaces after commas)

```
suits,suited,social,club,events,members,night out,chat,dapper,style,dress up,black tie,gala
```

| Field | Value |
|---|---|
| Support URL | `https://www.manchestergents.com/guidelines` (it works while "coming soon" is on) |
| Marketing URL (optional) | `https://www.manchestergents.com` |
| Version | `1.0.1` |
| Copyright | `2027 PinstripeHQ Ltd` |
| Version release | **Manually release this version** |

### 2.5 Age rating

| Question | Answer |
|---|---|
| Parental controls | No |
| Age assurance | No (members confirm they're 18 or over themselves) |
| Unrestricted web access | No |
| User-generated content | Yes |
| Social media | No (no public feed) |
| Social media disabled for under-13s | No |
| Messaging and chat | Yes |
| Shared location | Yes (a member can send their location in a direct message) |
| Advertising | No |
| Alcohol, tobacco or drug use or references | Infrequent / mild |
| Dating and relationships | No |
| Mature or suggestive themes | None |
| Sexual content or nudity | None |
| Profanity or crude humour | Infrequent / mild |
| Violence, horror, weapons | None |
| Medical or treatment information; health or wellness | None |
| Gambling, simulated gambling, contests, loot boxes | No |

**Done 2026-12-23.** Apple worked out 13+, and it was raised to **18+** because membership is 18+.

### 2.6 App Privacy

**Answered and published 2026-12-23; app counting added and published 2026-12-24** (second table). The Play answers (3.4) also list a device ID for notifications; Apple's device ID answer is for app counting only.

- **Do you collect data?** Yes.
- **Is any of it used for tracking?** No, for every type.
- **Is it linked to the user?** Yes, for every type except Device ID.

| Tick this | Purpose |
|---|---|
| Contact Info: Name | App Functionality |
| Contact Info: Email Address | App Functionality, and Developer's Advertising or Marketing (news emails) |
| Contact Info: Phone Number | App Functionality |
| Contact Info: Other User Contact Info (Instagram username) | App Functionality |
| Location: Precise Location (only when a member shares it in a direct message) | App Functionality |
| User Content: Emails or Text Messages (chats) | App Functionality |
| User Content: Photos or Videos | App Functionality |
| User Content: Other User Content (bio, notes, reports) | App Functionality |
| Identifiers: User ID | App Functionality |

This table matches the privacy file inside 1.0.0 (`mobile/app.config.js`).

**For app counting** (Leo, 2026-12-24: on by default, with a switch in Profile). On Apple since 2026-12-24, and in the privacy file from 1.0.1. Leave everything not in these two tables unticked:

| Change | Purpose | Linked to the user |
|---|---|---|
| Identifiers: User ID (already ticked) | add Analytics | Yes |
| Usage Data: Product Interaction | Analytics | Yes |
| Diagnostics: Other Diagnostic Data | Analytics | Yes |
| Identifiers: Device ID | Analytics | No |

None is used for tracking. The same answers were saved in Play Console's Data safety on 2026-12-27 (3.4).

### 2.7 App Review information

- **Sign-in required:** Yes
- **User name and password:** the iOS review account (section 4)
- **Contact:** [your name], [your phone number], [your email]

**Notes**

```
Manchester Gents is a social club for adults (18+) that holds four suited social nights a year in Manchester, UK. Anyone can join, in the app or on our website: new members confirm their email address and they're in. There's nothing to buy in the app. From our launch, members can choose to support the club with a monthly payment on our website. It gives a Supporter badge and a thank-you on the website only: it unlocks nothing in the app, and the app has no link to it.

The account above is a ready member, so you don't need to confirm an email. The first time you sign in, the app shows a short version of our guidelines: scroll to the end and tap "I agree". Nothing else opens until you do.

What to look at:
- Home and Nights: tap a night, then say you're coming. That opens the night's chat.
- Chat: the community chat is open to every member. You can also message a member directly.
- Photos: open a past night, then its gallery.

User-generated content (guideline 1.2):
- Everyone agrees to the community guidelines before joining (Profile > Community guidelines).
- Press and hold a message to report it. Photos and profiles can be reported too.
- Block a member from their profile or from the chat's details. Their messages are hidden straight away.
- Our team is alerted to each report. We aim to look at every one within 24 hours, and always within 48. We remove content and members that break the rules.
- Contact: hello@manchestergents.com

Reference photo: we ask new members for a clear photo when they join. Only our team can see it. It helps us recognise someone if there's a problem with a photo or at a night.

Time Sensitive notifications are used only to tell our team that a member has reported something, so they can act on it quickly.

Location is used only when a member taps "Share my location" in a direct message.

To delete an account: Profile > Delete your account, or https://www.manchestergents.com/delete-account
```

### 2.8 Screenshots

| Size | Needed? | Pixels (portrait) |
|---|---|---|
| iPhone | **Yes**, 1 to 10 | 1206 × 2622 (or 1179 × 2556) |
| iPad 13" | **Yes**, because the app runs on iPad | 2064 × 2752 |
| iPhone Duo | Not until April 2027 | 1398 × 2034 and 2007 × 2853 |

**Uploaded 2026-12-23**, from `store-posters/app-stores/`. The Duo set takes both sizes in one slot: closed for home, a night, a night's chat and the profile; open for Chats, What's on, the gallery and Members. The large iPhone size (1320 × 2868) is in Media Manager.

**Header and search result** (new for iOS 27, both optional): 3840 × 1646 and 3840 × 2560. Words must stay inside Apple's safe area, with no prices, web addresses or alcohol. In `store-posters/source/`, `app-store-header-and-search.mjs` makes the header and `search-three-devices.mjs` makes the search picture. The search picture's words start a little outside the safe area so both sides look even; Apple's preview shows all of it on iPhone, Duo and iPad (2026-12-23).

PNG or JPEG, with no transparency. Suggested order: Home, a night, a night's chat, a gallery, Members, Profile.

Only use pictures of people who've said yes. **Claude can take these on the simulators with made-up members.**

---

## 3. Google Play Console

### 3.1 Create the app

**Already made**, in November 2026.

| Field | Value |
|---|---|
| App name | `Manchester Gents` |
| Default language | English (United Kingdom) |
| App or game | App |
| Free or paid | Free |
| Package name | `com.manchestergents.app` (set by the first upload) |

The first build has to be uploaded by hand: Claude gives you the `.aab` file, and you add it to a release.

### 3.2 Main store listing

**Saved 2026-12-23**, for the live and test apps, AI labels included. Not sent for review. Foldable screenshots are optional for now.

**Short description** (80 at most)

```
Members' app for Manchester's quarterly suited social: nights, chat and photos.
```

**Full description:** the same text as 2.4.

| Picture | Size |
|---|---|
| App icon | 512 × 512 PNG, up to 1 MB |
| Feature graphic | 1024 × 500, no transparency |
| Phone screenshots | 2 to 8 (4 or more is better), 9:16, at least 1080 px wide |

| Setting | Value |
|---|---|
| Category | Social |
| Tags | Events, Social |
| Contact email | `hello@manchestergents.com` (shown publicly) |
| Website | `https://www.manchestergents.com` |
| Countries | Everywhere except China |

### 3.3 App content forms

**All saved for the live app 2026-12-23.** Under Target audience, under-18s are also blocked from finding or downloading the app.

| Form | Answer |
|---|---|
| Privacy policy | `https://www.manchestergents.com/privacy` |
| Ads | No |
| App access (now called Sign-in details) | Restricted. Use the text below |
| Target audience | 18 and over only |
| Appeals to children | No |
| News app, government app, financial features, health | No to all |
| Advertising ID | Not used |
| Trader status | Yes. No terms link, as there's no terms page |
| Account deletion URL | `https://www.manchestergents.com/delete-account` |

The text below was saved on 2026-12-27 (498 characters; Google allows 500).

**Sign-in details, ready to paste.** Name: `Member account for review`. Username: the Android review account's email. You type the password. Other information:

```
Open the app, tap Sign in, and use the email and password above. It then shows our guidelines: scroll to the end and tap I agree. A ready member: no email to confirm, no code. Home shows the nights: say you're coming to open that night's chat. Chat has the community chat and direct messages. Past nights have a gallery. Press and hold a message to report it. Block a member from their profile. Members are 18 or over. Nothing to buy in the app. Members can support the club monthly on our website.
```

**Location permissions** (✅ saved on the live app, 2026-12-23). Tick **One-time location sharing** only. If it asks why approximate location isn't enough:

```
Members can choose to send where they are, once, in a private chat, so another member can find them at a venue. Approximate location is too rough to find someone on a street. The app never tracks anyone and targets Android 16, not 17.
```

Google wants this from every app that uses precise location by [27 January 2027](https://support.google.com/googleplay/android-developer/answer/17033915). Apps that target Android 17 must use Google's own location button for one-time sharing instead, so that's a change to make when the app moves to 17.

**Content rating questionnaire** (done 2026-12-23; 12+ or Teen in most places): category Social or Communication.

- Violence, sexual content, bad language, gambling: No
- Mentions alcohol: Yes, if asked (it wasn't)
- Dating: No
- Can block, can report, chat is moderated: Yes
- Limited to invited friends only: No
- Users can talk to each other or share content: Yes
- Shares a user's location with others: Yes
- Digital purchases: No

**Child safety standards** (Google asks every Social app for this)

- You need a public page saying child sexual abuse and exploitation is banned, and a named contact.
- The wording is on the community guidelines page: `https://www.manchestergents.com/guidelines#protecting-children` (on production once the new site is live):

> **Protecting children.** Manchester Gents is for adults aged 18 and over. We don't allow child sexual abuse or exploitation of any kind, in the app, on the website or at our nights. If we find it, we remove it, close the account and report it to the police and the authorities. To report a concern, use Report in the app or email hello@manchestergents.com.

- **Contact:** Leo Leung, `hello@manchestergents.com` (for the form only, not on the page)

### 3.4 Data safety

- **Do you collect or share user data?** Yes, collect. **Nothing is shared.**
- **Encrypted in transit?** Yes
- **Can people ask for their data to be deleted?** Yes
- **Independent security review?** No
- **Processed only for a moment (ephemerally)?** No, for every type

| Data | Required? | Why |
|---|---|---|
| Name | Required | App functionality, Account management |
| Email address | Required | App functionality, Account management, Developer communications |
| User IDs | Required | App functionality, Account management, Analytics |
| Phone number | Optional | App functionality |
| Other personal info (Instagram username) | Required | App functionality, Account management |
| Precise location | Optional | App functionality |
| Approximate location (Android lets people share only this) | Optional | App functionality |
| Other in-app messages | Optional | App functionality |
| Photos | Required | App functionality |
| Other user-generated content | Optional | App functionality |
| Other actions (places at nights) | Required | App functionality |
| Device or other IDs (for notifications and app counting) | Optional | App functionality, Analytics |
| App interactions (sign-ins and use; added 2026-12-27) | Required | Analytics |
| Diagnostics (app and system versions; added 2026-12-27; the switch in Profile turns it off) | Optional | Analytics |

---

## 4. The review accounts

**Made on live 2026-12-23**, one for each store, so one store's testing doesn't get in the other's way. Addresses are in the private notes, as this repo is public.

- `iOS Review` for Apple, `Android Review` for Google. Email goes to the PinstripeHQ Gmail.
- Already confirmed, guidelines agreed (the short version from 29 December asks them once more, before anything opens: say so in the 1.0.1 review notes), no photo, no news emails, not admins, not down for any night. The reviewer can say they're coming themselves.
- Leo set both passwords on 2026-12-23. Keep the passwords in 1Password and type them into the two consoles yourself.

They appear in the members list, so tell the other admins.

---

## 5. Upload keys

- **Apple: sorted.** The old key file is gone from the Mac, but Expo had stored its own App Store key in October (`3J7WBM7U5R`). It covers every app on your Apple account, and uploads use it now.
- **Google, UAT app: sorted (2026-12-26).** A new key, on the Mac mini only, that can release test versions of the UAT app and nothing else. The lost one is deleted. Saved in 1Password (Homelab API Keys).
- **Google, live app: no key.** Those builds go up by hand in Play Console. If you want one later, make it a separate account limited to the live app.

---

## 6. Checklist

- [x] Play Console: the 14-day rule doesn't show (2026-12-23)
- [x] App Store Connect record made, Apple ID number sent to Claude
- [x] Play Console app made
- [x] New Play upload key in 1Password (UAT app, 2026-12-26)
- [x] Privacy policy blanks filled in
- [x] Child safety wording agreed and on the guidelines page
- [x] Production up, with "coming soon" on
- [x] Review accounts made
- [x] Their passwords set
- [x] Typed into both stores (2026-12-23)
- [x] Screenshots, header, search result and feature graphic uploaded
- [x] Privacy and age rating forms, Apple and Google
- [x] Google: sign-in details and target audience (2026-12-23)
- [x] Google: Managed publishing on (2026-12-23)
- [x] Google: production release of build 3 saved (2026-12-23)
- [x] Google: sent for review (2026-12-23), publish by hand
- [x] Apple: 1.0.1 (build 9) submitted 2026-12-27, set to release by hand. Approved (seen 2027-01-01), not released
- [x] Google: 1.0.1 (build 12) sent for review 2026-12-27, 14:39, no release notes, 100% of all chosen countries, managed publishing on. The listing's reporting line, Data safety and the sign-in text went with it. Build 12 is on internal testing too (15:18)

Checked against Apple's and Google's help pages on 2026-12-22:
[Apple screenshots](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/),
[Google 14-day rule](https://support.google.com/googleplay/android-developer/answer/14151465),
[Google child safety](https://support.google.com/googleplay/android-developer/answer/14747720),
[Google listing pictures](https://support.google.com/googleplay/android-developer/answer/9866151).
