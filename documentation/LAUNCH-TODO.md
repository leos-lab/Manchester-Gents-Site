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

## Close before launch

- [ ] **Sign-up checks.** Right now anyone can register, and a place can be claimed automatically (architect review round 1, `documentation/reviews/round1-architect.md`). Leo chose: verify the email address only (no admin approval).
- [ ] **Security headers on the Worker:** CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy` and frame protection (same review).
- ✅ **Mute a chat**, per chat, synced across devices. No pushes while muted; mentions still come through (as WhatsApp and iMessage do). Built 2026-12-22; still to deploy and check on dev.
- ✅ **@mentions in group chats:** a picker as you type `@`, highlighted in the bubble, and a push even when the chat is muted. Built 2026-12-22 (migration `20261222150000_chat_mentions` first); still to deploy and check on dev.
- [ ] **Search inside a chat:** find a message and jump to it (on the app and the website).

## Store requirements

Checked in the code 2026-12-22:

- ✅ Account deletion in the app (`mobile/app/delete-account.js`, with the password and a confirmation). Apple 5.1.1(v).
- ✅ Report a message (`ChatRoom` menu "Report this message") and block a member (chat info and their profile). Admins see reports at `/admin/chat-reports`. Apple 1.2 (user-generated content).
- ✅ Agreeing to the community guidelines and confirming you're an adult at sign-up (`mobile/app/register.js`). Apple 1.2 needs terms that rule out objectionable content.
- ✅ Privacy policy in the app (`info/privacy`) and a privacy manifest (`privacyManifests` in `mobile/app.config.js`).
- ✅ Permission texts for the camera, photo library and saving photos.
- ✅ Sign in with Apple isn't needed: the app has no third-party sign-in (Apple 4.8).
- [ ] **Leo:** a **review account for Apple and Google.** Sign-in is required and new members wait for approval, so reviewers need a ready, approved member, with notes saying what the club is and that a night's chat opens after you RSVP. Create a member for this on prod, not a test member.
- [ ] **Apple 1.2:** say in the review notes that reports are acted on within 24 hours, and give a contact address. Check that an admin is alerted when a report comes in.
- [ ] **Leo:** App Store Connect, the **App Privacy** labels (from the privacy manifest: contact info, photos, user content, identifiers; no tracking).
- [ ] **Leo:** Play Console, the **Data safety** form, the content rating questionnaire and target audience (18+).
- [ ] **Leo:** store listings: name "Manchester Gents", screenshots (6.9" iPhone, and Android phone), description, support URL and privacy policy URL.
- [ ] **Leo:** the production App Store Connect record and Play app (`com.manchestergents.app`; only the UAT ones exist).
- [ ] **Leo:** restore the App Store Connect API key and the Play upload key to the Mac, or save them in 1Password (missing since 2026-11-30, see `UAT-TODO.md`).
- [ ] Submit by **29 December**: review over the holidays can take several days.

## Release (see the KB article for the steps)

- [ ] UAT onto its Worker, then a full UAT rehearsal.
- [ ] Prod Worker: Hyperdrive, secrets, VAPID key, and `main` no longer auto-deploys to Vercel.
- [ ] chat-prod on the VPS; the migration on the prod DB; the read-receipt start date.
- [ ] Live failover drill (Leo around).
- [ ] Production app builds with update signing.
