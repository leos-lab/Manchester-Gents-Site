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
| 28 December | Build the production app, make the review account |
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

**Saved 2026-12-23**, with the review notes in 2.7. The review contact is in too. Still empty: the build, screenshots and review sign-in.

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
• Report a message, photo or profile, and the team reviews it within 24 hours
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
| Version | `1.0.0` |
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

**Answered and published 2026-12-23.** The Play answers (3.4) also list a device ID for notifications; Apple's answers and the app's privacy file don't.

- **Do you collect data?** Yes.
- **Is any of it used for tracking?** No, for every type.
- **Is it linked to the user?** Yes, for every type.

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

Leave everything else unticked. This matches the privacy file inside the app (`mobile/app.config.js`).

### 2.7 App Review information

- **Sign-in required:** Yes
- **User name and password:** the review account (section 4)
- **Contact:** [your name], [your phone number], [your email]

**Notes**

```
Manchester Gents is a social club for adults (18+) that holds four suited social nights a year in Manchester, UK. Anyone can join, in the app or on our website: new members confirm their email address and they're in. There's nothing to buy.

The account above is a ready member, so you don't need to confirm an email.

What to look at:
- Home and Nights: tap a night, then say you're coming. That opens the night's chat.
- Chat: the community chat is open to every member. You can also message a member directly.
- Photos: open a past night, then its gallery.

User-generated content (guideline 1.2):
- Everyone agrees to the community guidelines before joining (Profile > Community guidelines).
- Press and hold a message to report it. Photos and profiles can be reported too.
- Block a member from their profile or from the chat's details. Their messages are hidden straight away.
- Our team is alerted to each report and reviews it within 24 hours. We remove content and members that break the rules.
- Contact: hello@manchestergents.com

Reference photo: we ask new members for a clear photo when they join. Only our team can see it. It helps us recognise someone if there's a problem with a photo or at a night.

Location is used only when a member taps "Share my location" in a direct message.

To delete an account: Profile > Delete your account, or https://www.manchestergents.com/delete-account
```

### 2.8 Screenshots

| Size | Needed? | Pixels (portrait) |
|---|---|---|
| iPhone | **Yes**, 1 to 10 | 1206 × 2622 (or 1179 × 2556) |
| iPad 13" | **Yes**, because the app runs on iPad | 2064 × 2752 |
| iPhone Duo | Not until April 2027 | 1398 × 2034 and 2007 × 2853 |

PNG or JPEG, with no transparency. Suggested order: Home, a night, a night's chat, a gallery, Members, Profile.

Only use pictures of people who've said yes. **Claude can take these on the simulators with made-up members.**

---

## 3. Google Play Console

### 3.1 Create the app

| Field | Value |
|---|---|
| App name | `Manchester Gents` |
| Default language | English (United Kingdom) |
| App or game | App |
| Free or paid | Free |
| Package name | `com.manchestergents.app` (set by the first upload) |

The first build has to be uploaded by hand: Claude gives you the `.aab` file, and you add it to a release.

### 3.2 Main store listing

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
| Contact email | `hello@manchestergents.com` (shown publicly) |
| Website | `https://www.manchestergents.com` |
| Countries | United Kingdom |

### 3.3 App content forms

| Form | Answer |
|---|---|
| Privacy policy | `https://www.manchestergents.com/privacy` |
| Ads | No |
| App access | Restricted. Add the review account and the notes from 2.7 |
| Target audience | 18 and over only |
| Appeals to children | No |
| News app, government app, financial features, health | No to all |
| Advertising ID | Not used |
| Account deletion URL | `https://www.manchestergents.com/delete-account` |

**Content rating questionnaire:** category Social or Communication.

- Violence, sexual content, bad language, gambling: No
- Mentions alcohol: Yes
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
| User IDs | Required | App functionality, Account management |
| Phone number | Optional | App functionality |
| Other personal info (Instagram username) | Required | App functionality, Account management |
| Precise location | Optional | App functionality |
| Other in-app messages | Optional | App functionality |
| Photos | Required | App functionality |
| Other user-generated content | Optional | App functionality |
| Other actions (places at nights) | Required | App functionality |
| Device or other IDs (for notifications) | Optional | App functionality |

---

## 4. The review account

Make this in the **live app** once it's built: the website can't take the sign-up photo while "coming soon" is on. Both stores can use the same one.

- Name: `Alex Review`
- Email: `review@manchestergents.com`, which reaches the club's Gmail
- Confirm the email, or the launch-day email check will stop the reviewer. Add a profile photo that isn't a real member
- Put it down for the next night, so its chat is already open
- Make sure at least one past night has a gallery
- Don't make it an admin
- Keep the password in 1Password, and type it into the two consoles yourself

It will appear in the members list, so you may want to tell the other admins.

---

## 5. Upload keys

- **Apple: sorted.** The old key file is gone from the Mac, but Expo had stored its own App Store key in October (`3J7WBM7U5R`). It covers every app on your Apple account, and uploads use it now.
- **Google: needs a new key file.** A lost one can't be downloaded again. It takes about 5 minutes:
  1. Google Cloud console → project `mcr-gents-uat` → IAM → Service Accounts.
  2. Open the account you used for Play uploads → Keys → Add key → JSON.
  3. Save it to 1Password (Homelab API Keys), then delete the download.
  4. In Play Console → Users and permissions, check that the account can release both apps.

---

## 6. Checklist

- [ ] Play Console: does the 14-day rule apply?
- [x] App Store Connect record made, Apple ID number sent to Claude
- [ ] Play Console app made
- [ ] New Play upload key in 1Password
- [x] Privacy policy blanks filled in
- [x] Child safety wording agreed and on the guidelines page
- [x] Production up, with "coming soon" on
- [ ] Review account made
- [ ] Screenshots (taken 2026-12-23, waiting for Leo), feature graphic
- [ ] Privacy and age rating forms: Apple done, Google to do
- [ ] Submitted by 29 December, set to release by hand

Checked against Apple's and Google's help pages on 2026-12-22:
[Apple screenshots](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/),
[Google 14-day rule](https://support.google.com/googleplay/android-developer/answer/14151465),
[Google child safety](https://support.google.com/googleplay/android-developer/answer/14747720),
[Google listing pictures](https://support.google.com/googleplay/android-developer/answer/9866151).
