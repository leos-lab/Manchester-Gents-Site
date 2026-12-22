# Manchester Gents app (iOS & Android)

Expo SDK 58, built with the iOS 27 SDK. Liquid Glass on iOS, resizable layouts
for the iPhone Duo (list and detail side by side when unfolded), native tabs.

**Phase 2** includes: sign-in, events (upcoming/past), RSVP and cancel, add to
calendar, event group chat (live, offline retry, typing, mute, announcements for
admins, report/block/delete), member profiles (events attended + Instagram chip,
no posts), your profile (avatar via Pinstripe, edit, sign out, delete account),
push notifications.

**Phase 3** adds: DMs with any member (Message button on profiles, New message
search in Chats), event photo galleries (grid, swipe viewer, save to Photos,
share, upload several photos at once), a photo strip on event pages, and
push notifications for new events and RSVP reminders.

## One-time setup

You need Node 22.13+ (or 24.3+), Xcode 27.1, and an Expo account.

```bash
cd mobile
cp .env.example .env            # set EXPO_PUBLIC_API_URL and EXPO_PUBLIC_CHAT_URL
npm run setup                   # installs every package at the SDK 58 version
npx eas-cli@latest login
npx eas-cli@latest init         # creates the Expo project; copy the id into EAS_PROJECT_ID in .env
```

Push notifications:
- **iOS:** `npx eas-cli credentials` sets up the APNs key with your Apple Developer account.
- **Android:** create a Firebase project, add an Android app with package
  `com.manchestergents.app`, download `google-services.json` into `mobile/`, and
  upload the FCM key in `npx eas-cli credentials`.

## Running it on your iPhone

The app uses native modules (Liquid Glass, native tabs, notifications), so it
runs in a development build, not Expo Go.

```bash
npx expo run:ios --device       # builds with your local Xcode 27.1 and installs on the plugged-in phone
# or in the cloud:
npx eas-cli build --profile development --platform ios
```

Then `npm start` and open the dev build. Android: `npx expo run:android --device`.

## What the backend needs (phase 1 branch)

On the website (`claude/in-app-chat`), set `CHAT_TOKEN_SECRET` and
`CHAT_SERVER_URL`, run the Prisma migration, and start the chat server
(`chat-server/`, `docker compose up -d` on the home server). Pinstripe needs
the `claude/member-photos` branch for avatar uploads.

To test against a website running on your Mac: set `EXPO_PUBLIC_API_URL` to
`http://<your Mac's LAN IP>:3000` and `EXPO_PUBLIC_CHAT_URL` to
`ws://<LAN IP>:8080/ws`.

## Test checklist

- [ ] Sign in with an email or Instagram handle; wrong password shows an error
- [ ] Events tab: upcoming and past; pull to refresh; with the Duo unfolded, the list and the chosen event side by side
- [ ] Event: reserve a spot (with and without a note), add to calendar, cancel
- [ ] After reserving: "Open event chat"; the chat appears in the Chats tab
- [ ] Chat: send, receive live from another account, typing indicator, scroll up for older messages
- [ ] Airplane mode: send a message, turn it off; it sends once
- [ ] Long-press: copy, view profile, report, block, delete (own; admin in event chats)
- [ ] Admin: megaphone toggle sends an announcement; muted members still get its push
- [ ] Mute bell in the chat header; unread badge on the Chats tab
- [ ] Push: lock the phone, send from another account, tap the notification → opens the chat
- [ ] Cancel your RSVP while the chat is open → you're taken out of the chat
- [ ] Member profile: events attended, member since, Instagram chip opens Instagram
- [ ] Profile: add/change/remove photo; edit name, Instagram and bio
- [ ] Delete account with your password (use a test account)
- [ ] An admin "log everyone out" on the website signs the app out too

Phase 3:
- [ ] Member profile → Message: DM opens; the other account receives it live and by push
- [ ] Chats → New message: search by name or @handle
- [ ] Block someone in a DM: neither side can send any more
- [ ] Past event → photo strip → gallery; swipe through, Save to Photos, Share
- [ ] Gallery → + → pick several photos: they upload with your name attached
- [ ] Website admin → Chat reports: remove a reported message (disappears in the app straight away), remove & ban (member can't post), unban
- [ ] Website admin → RSVP reminders: members with the app get a push that opens the event; others get the Instagram DM
- [ ] Create a new event on the website: app users get a "New Manchester Gents event" push

iPhone Duo (simulator: set the posture with Device Hub or the simulator tools):
- [ ] Unfolded: Chats, Events and Admin → Members show the list and the chosen item side by side; choosing a row opens it in the other pane (no push)
- [ ] Partly folded on the inner display in landscape: the two panes sit either side of the fold, nothing under it
- [ ] Fold with a chat open: it's pushed on the folded phone, with any unsent text; unfold again: it goes back beside the list
- [ ] Folded: everything works as on any iPhone (push to open, back to the list)
- [ ] Developer builds: `mcrgents://duo-preview` opens the same layout with sample rows, without signing in

## Tests

`npm test` runs the chat client against the real chat-server logic (needs the
local Postgres test database used by `chat-server` tests), plus plain-Node
tests such as the iPhone Duo layout rules (`test/duoLayout.test.mjs`).
