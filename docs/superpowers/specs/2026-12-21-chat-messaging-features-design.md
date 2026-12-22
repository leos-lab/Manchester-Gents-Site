# Chat: reactions, replies, edits, read receipts, link previews and browser notifications

Date: 2026-12-21. Status: for Leo's approval (reviewer's questions answered).

## Why

Chat is the main reason members should move from Instagram DMs to the club's
own app and site. It has to feel as complete as iMessage or WhatsApp, or
people will drift back. Members who never install the app must get the same
chat in a browser (or the site added to their Home Screen as a web app), live,
with notifications.

## Goals

1. **Reactions.** Any emoji, as on WhatsApp: a quick row of six plus a full
   picker with search and recently used emojis.
2. **Reply to a message.** The reply carries a quote of the original.
3. **Edit your own messages.** Any time, no limit, marked "Edited".
4. **Read receipts in every chat**, on by default, with a switch to turn them off.
5. **Link previews** for any link, from the page's own sharing details
   (Open Graph), and rich cards for our own pages.
6. **The website matches the app**: every feature above, live, on
   manchestergents.com/chat and the installed web app.
7. **Browser notifications** for the website and web app, with the same
   rules as the app's.

## Non-goals (this round)

- Chat list search, pinning and swipe actions, and several photos in one
  message. These are the second round, designed separately.
- Photos in chat edge to edge without the bubble frame (a separate polish item).
- Voice notes, video, stickers, disappearing messages, forwarding.
- "Delivered" ticks. Only "Sent" and "Read" are shown.

## Anti-goals (a failure even if it works)

- Anything a member posts that makes our servers reach Leo's home network
  (the N100 and the LAN behind it).
- Other sites seeing members' IP addresses because a preview picture loaded
  from them.
- A reported message that the author can quietly edit into something
  harmless before the team reads the report.
- Phones and browsers disagreeing: a reaction, edit or read showing in one
  and not the other, or only after a reload.
- Blocking that leaks. Someone you've blocked must not see your reactions or
  reads, and you must not see theirs.

## How chat works today (what this builds on)

- One chat server (`chat-server/`, Node and WebSockets, compose project
  `mg-chat` on the N100) serves the app and the website. It shares the
  website's Postgres database. The website tells it about changes through
  Postgres LISTEN/NOTIFY.
- Messages (`ChatMessage`) already have `replyToId` and `editedAt` columns.
  The server saves `replyToId` but doesn't check it is in the same chat, and
  nothing shows it. Nothing sets `editedAt`.
- Each member's read position is `ChatRoomMember.lastReadAt`, set by the
  `read` request. Community chat members get their row on first read.
- The app's client is `mobile/src/lib/chatClient.js` and the chat screen is
  `mobile/src/screens/ChatRoom.js` with `MessageBubble.js`. The website's
  client is `lib/chatClient.js` and its chat is `components/chat/ChatApp.js`.
- App notifications go out through Expo from `chat-server/src/push.js`. The
  community chat only notifies for announcements. People already in the chat
  aren't notified.
- The website has a web app manifest (`app/manifest.js`) but no service
  worker, so it has no browser notifications and no offline page.
- Website server code runs on Cloudflare Workers (OpenNext) on dev. UAT and
  production are still on Vercel until they move.

## Approaches considered

**Where link previews are fetched**
- On the chat server, inside Leo's home network. Simplest, but any link a
  member posts would make the N100 open it, and a crafted link could reach
  the router, NAS or Proxmox. Guards against that are easy to get wrong.
- **On the website, on Cloudflare (chosen by Leo).** The chat server asks the
  website. Cloudflare fetches the page far from the home network and the
  website stores the result. Preview pictures are served through our site.

**Emoji picker**
- **A picker built into the app and the website (chosen by Leo)**, the same on
  both, with search and recently used emojis.
- The phone's own emoji keyboard. Rejected: iPhones can't open straight to
  the emoji keyboard, so a quick reaction becomes a hunt.

**Browser notifications**
- **The open Web Push standard, sent by the chat server alongside Expo
  pushes.** One sensible way: Firebase or OneSignal would put an outside
  company in the middle for no gain.

## The design

### Reactions

- Press and hold a message (app, or website on a phone), or hover it (website
  on a computer), and a row appears above it: ❤️ 👍 😂 😮 😢 🥃 and a +
  that opens the full picker. The same row sits at the top of the app's
  message menu.
- One reaction per member per message. Picking another replaces it, and
  picking the same one again takes it off.
- Under the bubble's corner: a pill with up to three distinct emojis and the
  total, e.g. "❤️😂 4". Your own reaction is outlined in gold. Tapping the
  pill opens a sheet listing who reacted with what, yours first with "Tap to
  remove".
- Any single emoji is allowed, including skin tones, flags and joined
  emojis (one grapheme). The server rejects anything that isn't one emoji.
- Deleted messages lose their reactions from view. Reactions from someone
  you've blocked aren't shown to you, and yours aren't shown to them.
- **Notifications (my call):** the author of the message gets one ("Alfie
  reacted ❤️ to "See you at 8"") in one-to-one and group chats when they're
  not in the chat at the time. None in event and community chats, which
  would be too busy. Taking a reaction off sends nothing.
- Storage: a new `ChatReaction` table (messageId, userId, emoji, createdAt),
  one row per member per message, removed with the message's member or the
  message.

### Replies

- App: swipe a message right, or choose Reply in its menu. Website: a Reply
  button on hover, or in the menu on a phone.
- A strip above the message box shows "Replying to Alfie" and the first line
  (or "Photo" with a thumbnail, or "Location"), with an x to cancel.
- The sent message shows the quote above its text, in a slightly darker
  strip, with the original sender's name. Tapping it scrolls to the original
  and briefly highlights it. If the original isn't loaded yet, earlier
  messages load until it is, up to a sensible limit, then "Couldn't find
  that message".
- If the original was deleted, the quote says "Message deleted". If its
  author is someone you've blocked, the quote says "Message from someone
  you've blocked".
- The server checks the replied-to message is in the same chat (today it
  doesn't), and sends a small summary of it with the reply (sender, first
  200 characters, kind, thumbnail) so it shows without another lookup.
- A reply's notification reads like any message's.

### Edits

- Your own text messages and photo captions, any time, from the message
  menu ("Edit"). The message box fills with the text and shows "Editing
  message" with an x. Sending saves the edit. Location messages and system
  messages can't be edited. Deleted messages can't be edited.
- An edited message shows "Edited" next to its time. Everyone in the chat
  sees the change live. Members never see the earlier versions.
- Every earlier version is kept in a new `ChatMessageEdit` table (messageId,
  body, editedAt). Admins see the full history on the report screens (website
  `/admin/reports` and the app's reports screen), so a reported message can't
  be edited out of trouble. The report keeps the text as it was when
  reported.
- Edits send no notification. The chat list shows the edited text if it's
  the latest message.
- A link added or changed by an edit gets its preview refreshed.

### Read receipts (every chat, on by default)

- **One-to-one chats:** under your latest message the other person has
  read, "Read 9.41pm" (or "Read yesterday", "Read Tuesday" for older ones).
  Under your latest message if they haven't read it: "Sent".
- **Groups and event chats:** under your latest message, "Read by 3", or
  "Read by everyone" once all members have. Tapping it opens Message info.
- **Community chat:** "Seen by 42" under your latest message. Tapping it
  opens Message info.
- **Message info** (from tapping the line, or Info in the menu on your own
  messages): who has read it with when, newest first, then who hasn't yet (in
  groups and event chats; not in the community chat, where that list would be
  most of the club). Reactions are listed there too.
- Read means the chat was open and on screen when the message was there.
  This uses the existing `lastReadAt`, which the app and website already set
  when a chat is open. The website must only mark read when the tab is
  visible and focused.
- Live: when a member's read position moves, the server tells everyone in
  that chat, except people who have blocked them and people they've
  blocked. Receipts are worked out from read positions, so nothing per
  message is stored.
- **Starting fresh (Leo's decision):** receipts only count reads from the
  moment they launch. Reads recorded before then are never shown. A
  launch time (`readReceiptsFrom`, one value for the whole club) is set when
  the feature goes live; a read position before it counts as not read yet.
  Messages sent before it show no receipt at all.
- **A one-time note with a switch (Leo's decision):** the first time each
  member opens chat after launch, in the app or on the website, a note says
  "People can now see when you've read their messages", with a Read receipts
  switch, on by default, and a Done button. It shows once per member,
  wherever they see it first. The same switch lives in chat settings (app
  Profile, website profile) to change later.
- **What the switch does (my call, as WhatsApp does it):** off means nobody
  sees when you've read their messages, in any chat, and you stop seeing when
  others have read yours. It's one setting per member (`User.readReceipts`,
  default on), applied by the server, so phones and browsers agree. While a
  member has it off, their reads aren't sent to anyone and they get no
  receipts or Message info read lists. Reactions and Message info's
  reactions still show.
- Turning it back on doesn't reveal reads from while it was off: the server
  remembers when it was last switched on and treats earlier reads as unread
  for others.
- The privacy page gets a line saying members can see when you've read
  their messages unless you turn read receipts off (my call).

### Link previews

- The first link in a message gets a card under the text: the picture (if
  any), the site's name, the title and up to two lines of description.
  Tapping the card opens the link. On the app, our own links open in the
  app where there's a screen for them.
- Previews for other sites come from the page's Open Graph and Twitter card
  tags, falling back to the page title. No card if the page has no title.
- **Our own pages** (a night, a member, the gallery, the home page) are built
  from our database rather than fetched: a night shows its cover, name and
  date; a member shows their photo and name. A members-only page only shows
  details to people who can see them anyway.
- **How it's fetched (Leo's choice):**
  1. After saving a message with a link, the chat server calls a private
     website endpoint with a shared secret.
  2. The website (Cloudflare) fetches the page: http and https only, at most
     3 redirects, about 5 seconds, the first 512 KB of HTML only. It also
     refuses private and local addresses as a second guard.
     **My call:** the anti-goal covers the LAN behind the router, not Leo's
     public hostnames. Those already answer anyone on the internet, so a
     preview fetch is no different from a member opening the link.
  3. The website stores the result in a new `LinkPreview` table, keyed by the
     normalised URL and kept for 7 days before a refetch. It returns it to the
     chat server.
  4. The chat server attaches it to the message and tells the chat, so the
     card appears a moment after the message.
- **Pictures:** served through our own site
  (`/api/v1/link-preview/<id>/image`), fetched from the source once and
  cached at the edge by long cache headers. **My call:** the fetcher and the
  image route are plain Next.js routes, so they work the same on Cloudflare
  (dev) and Vercel (UAT and production until they move). Phones and browsers never contact the other site.
  Only http and https images up to 5 MB.
- The person sending can remove a preview from their own message (Remove
  preview, in the message menu), for when a link's card is unwanted.
- A failed fetch means no card, and nothing else changes.

### The website matches the app

- Every feature above works the same on `/chat`, live, on a computer (hover
  actions, right-click menu) and on a phone browser (press and hold, a bottom
  sheet).
- **Browser notifications:**
  - A service worker for the site. It shows notifications, opens the right
    chat when one is tapped, and shows a simple "You're offline" page.
  - In chat, a one-time banner offers "Turn on notifications". It asks the
    browser's permission only when tapped, never on page load.
  - On iPhone and iPad in Safari, where Apple only allows notifications for
    sites added to the Home Screen, the banner explains how to add it instead.
  - Subscriptions are saved through a website endpoint in a new
    `WebPushSubscription` table (userId, endpoint, keys, user agent). They're
    removed on sign-out, on password change, when the browser reports them
    gone, and when the account is deleted.
  - The chat server sends Web Push using VAPID keys, which are kept in
    1Password and the server's env. Same rules as app notifications: muted
    chats, the community chat only for announcements, nobody already looking
    at the chat. A member with both the app and a browser gets both, unless
    one of them is looking at the chat.
  - Existing site notifications (announcements and night reminders) go to
    browsers too. **My call:** in addition to email, never instead of it.
    Web Push can't confirm anyone saw it (Expo's delivery receipts can), so a
    browser subscription doesn't count as "has the app" in the
    reminder and announcement checks. A browser-only member gets both.
  - These are sent by the website, which hands each browser send to the
    chat server (a `web_push` notice on the existing Postgres channel), so
    only the chat server holds the VAPID private key. The website keeps the
    public key, which browsers need to subscribe. (Changed while planning:
    the Web Push library needs Node crypto that Cloudflare Workers may not
    provide, and one key holder is simpler.)

### Protocol changes (chat server)

New requests: `react` (messageId, emoji or null), `edit` (messageId,
body), `reactions` (messageId: the full list), `message_info` (messageId),
`remove_preview` (messageId).

New events to everyone in the chat: `reaction` (messageId, the summary
of its reactions), `edited` (the updated message), `read_state` (roomId,
userId, at), `preview` (messageId, the preview).

Messages from `history`, `message` and `sent` gain:
- `reactions`: a summary with counts per emoji and the viewer's own.
- `replyTo`: the summary of the replied-to message.
- `preview`.
- `editedAt`, which is already sent.

Joining a chat returns everyone's read positions, so receipts show
straight away. Older app versions ignore the new fields and keep working.

## Constraints

- Work on `dev`. Database changes go through Prisma migrations on the dev
  database. Production migrations and deploys need Leo's go-ahead each time.
  Only chat-dev is rebuilt on the N100.
- The app is dark-only, UK English, sentence case, no capitals for emphasis.
  Brand colours: navy, gold, cream.
- Release builds of the app must keep working against the current server
  until it's updated, and the reverse.
- Chat-server tests run against a throwaway Postgres on the N100 (see the KB
  article). Test members only, and no posts in the community chat.

## Left to the builder

- The emoji picker libraries: something like `rn-emoji-keyboard` for the app
  and `emoji-picker-element` for the website, as long as both use the same
  emoji set and recently used works.
- How the reply swipe feels (distance, haptic on the app) within the
  existing animation conventions (`src/components/Motion.js`, Reduce Motion
  respected).
- Exact limits: the rate of reactions and edits, how many messages to load
  when jumping to a quoted one, the preview cache times.
- The table and column names, and the order the work is done in, as long as
  the server ships before the app and website rely on it.
- How the website's service worker is built and registered with Next.js and
  OpenNext.
