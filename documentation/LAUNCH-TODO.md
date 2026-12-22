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

- ✅ **Sign-up checks:** new members confirm their email address, no admin approval (Leo's choice; architect review round 1, `documentation/reviews/round1-architect.md`). On dev and UAT since 2026-12-22. `e2e/email-verification.e2e.test.mjs` passes on both.
- ✅ **Security headers on the Worker:** CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy` and frame protection. On dev and UAT since 2026-12-22, nothing blocked on any page tested. Prod's own image hosts aren't checked: 134 profile photos on prod are still on `res.cloudinary.com`, so run `scripts/migrate-photos-to-pinstripe.mjs` with the release or the CSP blocks them.
- ✅ **Mute a chat**, per chat, synced across devices. No pushes while muted; mentions still come through (as WhatsApp and iMessage do). On dev and UAT since 2026-12-22.
- ✅ **@mentions in group chats:** a picker as you type `@`, highlighted in the bubble, and a push even when the chat is muted. On dev and UAT since 2026-12-22.
- ✅ **Search inside a chat:** find a message and jump to it (app and website). On dev and UAT since 2026-12-22.
- [ ] **Leo:** the blanks in the privacy policy (`lib/consentContent.js`): who runs the club, their address, the country, the month and year. Also: it doesn't list ImgBB, which holds some cover images.
- [ ] **Photo service:** anyone can create or change a gallery with `createIfMissing=true` without signing in. Needs a careful fix of its own before launch. The two fixes reviewed on 2026-12-22 (`6682ece`, `d2bd1f4`) wait for Leo's yes.

## Store requirements

Checked in the code 2026-12-22:

- ✅ Account deletion in the app (`mobile/app/delete-account.js`, with the password and a confirmation). Apple 5.1.1(v).
- ✅ Report a message (`ChatRoom` menu "Report this message") and block a member (chat info and their profile; on the website too since 2026-12-22, not deployed yet). Admins see reports at `/admin/chat-reports`. Apple 1.2 (user-generated content).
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
- [ ] **Leo:** restore the App Store Connect API key and the Play upload key to the Mac, or save them in 1Password (missing since 2026-11-30, see `UAT-TODO.md`).
- [ ] Submit by **29 December**: review over the holidays can take several days.

## Release (see the KB article for the steps)

- [ ] UAT is on its Worker (2026-12-22), and all four platforms were tested there that night. A rehearsal of the launch itself is still to do.
- [ ] Prod Worker `mg-site`: Hyperdrive, VAPID key and 6 of 7 secrets are set, and a trial build works (2026-12-22). Missing: `NEXTAUTH_SECRET` (a new one signs everyone out of the website once). `NEXT_PUBLIC_COMING_SOON` is `false` in `cloudflare/prod.build.env`, so **deploying prod is the launch**.
- [ ] `main` no longer auto-deploys to Vercel. Until launch keep prod's coming-soon page on: `main` still has the admin-page hole fixed on dev and UAT on 2026-12-22.
- [ ] chat-prod on the VPS (`/opt/mg-chat/.env.prod` is started: still needs the database URLs, the Expo token and the tunnel token); the migration on the prod DB; the read-receipt start date.
- [ ] Live failover drill (Leo around).
- [ ] Production app builds with update signing.

## Known small things, for after launch unless Leo says otherwise

Found testing UAT on 2026-12-22. None loses messages or lets anyone in who shouldn't be.

Chat, app:
- Flicking up while a burst of messages is arriving can pull you back down (Android, 3 of 8). A second flick works.
- Jumping to a search result clears the number on the "latest messages" button, though those messages are still unread (iPhone and Android).
- Just after you block someone from their profile or chat info, an open group chat hides only some of their messages until it's reopened. Fixed on the website; the app needs the same in `ChatRoom.js`: its `block_changed` listener has to take their messages out of the loaded window, and hide quotes of them (`hideBlocked` in `lib/chatBlocks.js`).
- If two members have blocked each other, Unblock wasn't always offered. Fixed on the website and in the profile it gives the app (`/api/v1/members/:id`), so the app needs no new build, only the website deployed.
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
- ✅ Blocking and unblocking on the website: a member's profile, a direct chat's Info and message menus (Leo asked for it, 2026-12-22). To deploy and check: `e2e/app-api.e2e.test.mjs`, then by hand.
- The chat list flashes "Offline. Reconnecting…" on every short drop.
- A block made in the app shows in a chat open on the website once you come back to its tab, not while you watch: the chat server doesn't tell a member's other devices.
- Admin: "Make a reset link" acts without asking first.
- Links inside sentences are marked by colour alone, and night pages skip a heading level (accessibility).
- `/api/events` shows the test nights to anyone (nothing private).
- If the database fails at the moment someone saves their profile, photo or password, the website signs them out.
- The reasons a session ends are in both `lib/auth.js` and `lib/signedOut.js`: one shared function would keep them the same.

Never tested, because a simulator can't: push notifications, the camera, real keyboards and autofill, VoiceOver and TalkBack themselves, Safari on a real iPhone, and a real iPhone Duo.
