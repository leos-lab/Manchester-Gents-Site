# Chat messaging features Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reactions (any emoji), replies, edits, read receipts (on by default, with a switch), link previews and browser notifications, live on the app and the website.

**Architecture:** The chat server (`chat-server/`, Node + ws + pg) owns every live feature: new requests and events on the existing WebSocket protocol, new tables in the shared Postgres. The website (Next.js) fetches link previews on its own host, serves preview pictures, stores web-push subscriptions and hands browser sends to the chat server over the existing `mg_chat` LISTEN/NOTIFY channel. The Expo app and the website chat each get the same features over their own `ChatClient`.

**Tech Stack:** Node 22 `node:test`, `ws`, `pg`, Prisma 6 migrations, Next.js 15 App Router, Expo SDK 58 / React Native 0.88, Reanimated 4, react-native-gesture-handler 3, `web-push` (chat server), `rn-emoji-keyboard` (app), `emoji-picker-element` (website).

**Spec:** `docs/superpowers/specs/2026-12-21-chat-messaging-features-design.md`. Read it before any task; this plan only adds the decisions it leaves open.

## Global Constraints

- Work on branch `dev`; no new branches. Commit after each task, with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Format with `npx prettier --single-quote --print-width 160 --trailing-comma none` (app and chat-server). Website files keep their existing style.
- Copy: UK English, sentence case, no all-caps, no arrows on buttons. Exact strings from the spec: "Edited", "Read 9.41pm" pattern, "Read by 3", "Read by everyone", "Seen by 42", "Sent", "Message deleted", "Message from someone you've blocked", "Replying to <name>", "Editing message", "Couldn't find that message", "People can now see when you've read their messages", "Turn on notifications", "Remove preview".
- Quick reactions, in order: ❤️ 👍 😂 😮 😢 🥃. One reaction per member per message.
- Edits: own TEXT messages and photo captions, no time limit; never LOCATION, SYSTEM, ANNOUNCEMENT-by-others or deleted messages.
- Read receipts count only reads after the club-wide launch time (`GlobalSetting` key `readReceiptsFrom`) and after the reader last switched receipts on (`User.readReceiptsOnAt`). A member with `User.readReceipts = false` sends no reads and sees none.
- Blocking works both ways for reactions, reads, typing and quotes.
- Link-preview fetch limits: http/https only, ≤3 redirects, 5 s timeout, first 512 KB of HTML, images ≤5 MB, preview kept 7 days.
- Nothing a member posts may make the N100 fetch a URL: the chat server never fetches member-supplied URLs; only the website does.
- The app is dark-only; colours from `mobile/src/theme.js`; Reduce Motion respected (`ReduceMotion.System`).
- Old app builds must keep working against the new server (new fields are additive; no existing field changes meaning).
- **Gates (stop and ask Leo, each time):** applying a migration to the dev database, rebuilding chat-dev on the N100, deploying the website, installing on a phone, adding secrets. Never touch prod. Never run `prisma migrate reset`.
- Chat-server tests run against a throwaway Postgres (KB article `manchester-gents-site.md`, "chat-server test method"). Test members only; never post in the community chat on dev.

## Review Focus

1. **A reply to a message in another chat** (crafted `replyToId`): the server must refuse it, or a member could quote a DM in a group. Test in Task 3.
2. **A member editing a message after it was reported:** the report must still show the reported text and the full history. Test in Task 4.
3. **Read receipts between members who've blocked each other, or where one has receipts off:** no `read_state` may reach the other in either direction, including on join. Test in Task 5.
4. **A link to a private or local address** (`http://192.168.68.27`, `http://localhost`, `http://[::1]`, `http://10.0.0.1`, redirect to one, `og:image` pointing at one): no fetch, no card. Test in Task 6.
5. **Two phones and a browser for one member:** a reaction, edit or read from one shows on the others live without reload, and the member's own client doesn't double-apply its optimistic change. Test in Task 9 (client merge) and in Task 17's live check.

---

## File map

**Chat server**
- Modify `chat-server/src/hub.js`: handlers `react`, `reactions`, `edit`, `message_info`, `remove_preview`; `read` broadcasts; `join` returns read states; NOTIFY handlers `onWebPush`, `onPreviewReady`.
- Modify `chat-server/src/store.js`: reaction, edit, receipt, preview, web-push queries; `shapeMessage` gains `reactions`, `replyTo`, `preview`.
- Create `chat-server/src/emoji.js`: `isSingleEmoji(text)`.
- Create `chat-server/src/links.js`: `firstLink(body)`.
- Create `chat-server/src/previewClient.js`: asks the website for a preview.
- Create `chat-server/src/webPush.js`: Web Push sender.
- Modify `chat-server/src/push.js`: ignore non-Expo targets.
- Modify `chat-server/src/server.js`: env, composing pushers, NOTIFY dispatch.
- Create `chat-server/test/setup.js` (moved out of `hub.test.js`); create `chat-server/test/messaging.test.js`, `chat-server/test/emoji.test.js`, `chat-server/test/links.test.js`.

**Database**
- Modify `prisma/schema.prisma`; create `prisma/migrations/20261221120000_chat_messaging_features/migration.sql`.

**Website**
- Create `lib/linkPreview.js` (parse, guard, normalise, own-page previews, fetch), `app/api/internal/link-preview/route.js`, `app/api/v1/link-preview/[id]/image/route.js`, `test/linkPreview.test.mjs`.
- Create `app/api/v1/web-push/route.js`, `lib/webPushRelay.js`, `public/sw.js`, `app/offline/page.js`, `components/ServiceWorker.js`, `components/chat/NotificationsBanner.js`.
- Modify `lib/expoPush.js` (`pushToUsers` also relays to browsers), `lib/sessionVersion.js`, `app/api/v1/me/route.js`, `app/api/v1/admin/reports/route.js`, `app/admin/chat-reports/page.js`, `app/privacy/page.js`, `app/profile/page.js`, `app/layout.js`.
- Modify `lib/chatClient.js`, `components/chat/ChatApp.js`; create `components/chat/Reactions.js`, `components/chat/EmojiPicker.js`, `components/chat/ReplyQuote.js`, `components/chat/LinkPreviewCard.js`, `components/chat/ReceiptLine.js`, `components/chat/MessageInfoPanel.js`, `components/chat/ReadReceiptsNote.js`, `lib/chatReceipts.js`, `test/chatReceipts.test.mjs`.

**App**
- Modify `mobile/src/lib/chatClient.js`, `mobile/src/screens/ChatRoom.js`, `mobile/src/components/MessageBubble.js`, `mobile/src/components/MessageMenu.ios.js`, `mobile/app/_layout.js`, `mobile/app/(tabs)/profile/index.js`, `mobile/app/(tabs)/chats/index.js`.
- Create `mobile/src/lib/receipts.js`, `mobile/src/components/chat/ReactionBar.js`, `mobile/src/components/chat/ReactionPill.js`, `mobile/src/components/chat/ReplyQuote.js`, `mobile/src/components/chat/ComposerStrip.js`, `mobile/src/components/chat/LinkPreviewCard.js`, `mobile/src/components/chat/ReceiptLine.js`, `mobile/src/components/chat/ReadReceiptsNote.js`, `mobile/app/message-info.js`, `mobile/app/emoji-picker.js`, `mobile/test/receipts.test.mjs`, `mobile/test/chatMerge.test.mjs`.

---

### Task 1: Schema, migration and shared test setup

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20261221120000_chat_messaging_features/migration.sql`
- Create: `chat-server/test/setup.js`; Modify: `chat-server/test/hub.test.js`

**Interfaces:**
- Produces (tables, Prisma names):
  - `ChatReaction { messageId String, userId String, emoji String, createdAt DateTime @default(now()) }`, `@@id([messageId, userId])`, `@@index([messageId])`, relations cascade on message and user delete.
  - `ChatMessageEdit { id String @id @default(cuid()), messageId String, body String?, editedAt DateTime @default(now()) }`, `@@index([messageId, editedAt])`, cascade on message.
  - `LinkPreview { id String @id @default(cuid()), url String @unique, kind String /* 'web' | 'night' | 'member' | 'site' */, title String, description String?, siteName String?, imageUrl String?, fetchedAt DateTime @default(now()) }`.
  - `ChatMessage` gains `linkPreviewId String?` (relation to LinkPreview, `onDelete: SetNull`) and `previewRemoved Boolean @default(false)`.
  - `ChatReport` gains `bodyAtReport String?`.
  - `User` gains `readReceipts Boolean @default(true)`, `readReceiptsOnAt DateTime?`, `readReceiptsNoteSeenAt DateTime?`.
  - `WebPushSubscription { id String @id @default(cuid()), userId String, endpoint String @unique, p256dh String, auth String, userAgent String?, createdAt DateTime @default(now()) }`, `@@index([userId])`, cascade on user delete.
  - The migration ends with `INSERT INTO "GlobalSetting" ("key","value","updatedAt") VALUES ('readReceiptsFrom', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), now()) ON CONFLICT ("key") DO NOTHING;` so the launch time is when the migration runs on each database.
- Produces (tests): `chat-server/test/setup.js` exports `pool`, `sql(q)`, `seed()`, `fakeConn()`, `setup()` exactly as they are in `hub.test.js` today; `seed()` also truncates `"LinkPreview"` and `"WebPushSubscription"`.

- [ ] **Step 1:** Edit `prisma/schema.prisma` with the models and fields above. Run `npx prisma validate`. Expected: "The schema at prisma/schema.prisma is valid".
- [ ] **Step 2:** Generate the SQL without touching any database: `git show HEAD:prisma/schema.prisma > /Volumes/claude/claude-501/s/156363461289/scratchpad/schema.before.prisma && npx prisma migrate diff --from-schema-datamodel /Volumes/claude/claude-501/s/156363461289/scratchpad/schema.before.prisma --to-schema-datamodel prisma/schema.prisma --script > prisma/migrations/20261221120000_chat_messaging_features/migration.sql`, then append the `GlobalSetting` insert. Read the SQL: only CREATE TABLE / ALTER TABLE ADD COLUMN / CREATE INDEX / ADD CONSTRAINT, no DROP.
- [ ] **Step 3:** Move the helpers out of `hub.test.js` into `test/setup.js` and import them back. Start the throwaway Postgres on the N100, `migrate deploy` to it, and run `TEST_DATABASE_URL=… npm test` in `chat-server/`. Expected: the existing 20 tests pass.
- [ ] **Step 4:** Commit (`prisma/schema.prisma`, the migration folder, `chat-server/test/`). The dev database is **not** migrated in this task (gate in Task 17).

### Task 2: Reactions on the chat server

**Files:**
- Create: `chat-server/src/emoji.js`, `chat-server/test/emoji.test.js`, `chat-server/test/messaging.test.js`
- Modify: `chat-server/src/store.js`, `chat-server/src/hub.js`

**Interfaces:**
- Produces `isSingleEmoji(text: string): boolean`: true for exactly one grapheme (`Intl.Segmenter`, granularity 'grapheme') matching `/\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3/u`, length ≤ 32 code units.
- Produces request `{ type: 'react', messageId, emoji: string | null }` → reply `{ type: 'ok' }`; event to the room `{ type: 'reaction', roomId, messageId, reactions }`.
- Produces request `{ type: 'reactions', messageId }` → reply `{ type: 'reactions', messageId, people: [{ user: { id, name, photoUrl }, emoji, at }] }`, the viewer first, then newest first.
- Produces the summary shape on every message object and in `reaction` events: `reactions: { counts: [{ emoji, count }], total: number, mine: string | null }`, `counts` ordered by count desc then first-reacted asc. Computed per viewer (blocked people excluded both ways, `mine` per viewer), so `reaction` events are sent per connection, not as one broadcast payload.
- Produces store methods: `setReaction(messageId, userId, emoji | null): Promise<void>`, `reactionSummaries(messageIds: string[], viewer: { id, blocked: Set<string> }): Promise<Map<messageId, summary>>`, `reactionPeople(messageId, viewer)`.
- Consumes `setup()` from Task 1.

- [ ] **Step 1: Write failing tests** in `test/emoji.test.js`: `isSingleEmoji` is true for '❤️', '👍🏽', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', '👨‍👩‍👧', '🇬🇧', '1️⃣'; false for 'a', '', '❤️❤️', '<script>', '👍 ', ':)'.
- [ ] **Step 2: Write failing tests** in `test/messaging.test.js` (DM between alex and sam, plus the event room):
  - `react` with '🥃' then '❤️' leaves one row (`counts` = [{emoji:'❤️',count:1}], `mine` = '❤️' for alex, `null` for sam); `react` with `null` removes it.
  - an invalid emoji ('hello') replies error code `bad_emoji`.
  - reacting to a message in a room you can't read replies `forbidden`; to a deleted message replies `not_found`.
  - after sam blocks alex, alex's reaction is not in sam's summary and sam gets no `reaction` event for it.
  - history and `joined` messages carry `reactions`; a deleted message's `reactions` is the empty summary (`counts` [], `total` 0, `mine` null).
  - a reaction in a DM pushes to the author when they're not in the room: title 'Alex', body `reacted 🥃 to "Evening all"` (body quoted to 60 chars); in the event room, no push; removing a reaction, no push; reacting to your own message, no push.
- [ ] **Step 3:** Run `npm test` (with `TEST_DATABASE_URL`). Expected: the new tests fail.
- [ ] **Step 4: Implement** `isSingleEmoji`, the store methods (an upsert on `(messageId, userId)`; delete when `emoji` is null), the `react`/`reactions` handlers (rate-limited with the existing `rateLimited(conn)`), and `reactions` on every message the hub sends: `history`, `joined`, `sent`, `message` (empty summary for new messages). Push uses `store.pushTargets` filtered to the author.
- [ ] **Step 5:** Run `npm test`. Expected: all pass.
- [ ] **Step 6:** Commit.

### Task 3: Replies on the chat server

**Files:**
- Modify: `chat-server/src/store.js`, `chat-server/src/hub.js`, `chat-server/test/messaging.test.js`

**Interfaces:**
- Produces on every message with `replyToId`: `replyTo: { id, kind, sender: { id, name } | null, text: string | null /* first 200 chars */, imageUrl: string | null, deleted: boolean, blocked: boolean }`. When the original is deleted, `text` and `imageUrl` are null and `deleted` is true. When the viewer has blocked the original's author, `text` and `imageUrl` are null and `blocked` is true.
- `send` refuses a `replyToId` that isn't a message in the same room: error code `bad_reply`.

- [ ] **Step 1: Write failing tests:** a reply in the DM carries `replyTo.text` 'Evening all' and `sender.name` 'Alex'; a `replyToId` from the event room sent into the DM fails with `bad_reply`; after the original is deleted, `history` shows `replyTo.deleted` true and `text` null; for a viewer who blocked the original's author, `replyTo.blocked` is true.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement:** check `replyToId` in `sendMessage` with `store.getMessage` (same `roomId`); a LEFT JOIN on the replied-to message in `history`, `insertMessage` and `messageWithSender`; `shapeMessage(row, viewer)` builds `replyTo`.
- [ ] **Step 4:** Run. Expected: PASS. Then commit.

### Task 4: Edits, edit history and reports

**Files:**
- Modify: `chat-server/src/store.js`, `chat-server/src/hub.js`, `chat-server/test/messaging.test.js`
- Modify: `app/api/v1/admin/reports/route.js`, `app/admin/chat-reports/page.js`, `app/api/admin/chat-reports/[reportId]/route.js` (only if it returns message text), `mobile/app/(tabs)/admin/reports.js`

**Interfaces:**
- Produces request `{ type: 'edit', messageId, body }` → reply `{ type: 'edited', message }`; event to the room `{ type: 'edited', message }` (per viewer shape). Errors: `not_found`, `forbidden` (not yours), `not_editable` (deleted, LOCATION, SYSTEM, or not TEXT/IMAGE/ANNOUNCEMENT), `empty` (TEXT with blank body; an IMAGE caption may be blanked), `too_long`.
- Produces store `editMessage(messageId, body): Promise<row>`: in one transaction, inserts `ChatMessageEdit (messageId, body: old body)` and sets `body`, `editedAt = now()`.
- `report` stores `bodyAtReport` = the body at the time of the report.
- The admin reports API (`GET /api/v1/admin/reports`) items gain `message.bodyAtReport` and `message.edits: [{ body, editedAt }]` (oldest first). The website chat-reports page and the app's admin reports screen both show "As reported" with `bodyAtReport` and an "Edit history" list when there are edits.
- An edit sends no push. If the room's latest message is the edited one, it sends `rooms_changed` to that room's members.

- [ ] **Step 1: Write failing tests:** alex edits his message, and both alex and sam get `edited` with the new body and `editedAt` set; sam editing alex's message fails `forbidden`; editing a deleted message fails `not_editable`; after a report, then an edit, the `ChatReport` row's `bodyAtReport` is the original text and `ChatMessageEdit` has one row with the original text; no push is sent.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement** the handler and store methods, plus the report change. Update the admin reports API and page.
- [ ] **Step 4:** Run the chat-server tests and the website `npm run test:unit`. Expected: PASS. Commit.

### Task 5: Read receipts on the chat server

**Files:**
- Modify: `chat-server/src/store.js`, `chat-server/src/hub.js`, `chat-server/test/messaging.test.js`
- Modify: `app/api/v1/me/route.js`

**Interfaces:**
- Produces store `readStates(roomId, viewer): Promise<[{ userId, name, photoUrl, at: ISOString }]>`. Each member's effective read time is `lastReadAt`, counted only when `lastReadAt >= GREATEST(readReceiptsFrom, COALESCE(u.readReceiptsOnAt, readReceiptsFrom))` and `u.readReceipts`. Rows are excluded when either side has blocked the other. The result is empty when `viewer.readReceipts` is false.
- Produces store `receiptAudience(access): Promise<number>`: the number of members who could read the room, the sender excluded (DM 1; group: members; event: CONFIRMED signups; community: `null`, meaning not shown).
- `joined` gains `readStates`, `audience` (number | null) and `readReceiptsFrom` (ISO).
- `ready` gains `user.readReceipts` (boolean) and `user.readReceiptsNoteSeen` (boolean).
- `read` (existing) also sends `{ type: 'read_state', roomId, userId, at }` to each connection in the room whose viewer may see it (same rules). Nothing is sent when the reader has receipts off.
- Produces request `{ type: 'message_info', messageId }` → `{ type: 'message_info', messageId, readBy: [{ user, at }], notYet: [{ user }] | null, reactions: people[] }`. Only for the sender's own messages; `notYet` is null in the community chat; `readBy` is empty if the viewer has receipts off.
- `onUserChanged` (existing NOTIFY) also re-sends, for each open room the member belongs to, `{ type: 'read_state', roomId, userId, at: null | current }`, so turning receipts off hides that member's reads live.
- `PATCH /api/v1/me` accepts `readReceipts: boolean` (on turning on, it sets `readReceiptsOnAt = now()`) and `readReceiptsNoteSeen: true` (sets `readReceiptsNoteSeenAt = now()` if null). `GET /api/v1/me` returns both as `readReceipts`, `readReceiptsNoteSeen`. It already sends `user_changed`.

- [ ] **Step 1: Write failing tests** (set `readReceiptsFrom` in the seed to a fixed past time):
  - sam's read before `readReceiptsFrom` is not in alex's `readStates`; a read after it is.
  - when sam reads, alex (in the room) gets `read_state` for sam.
  - sam with `readReceipts=false`: alex gets no `read_state`, and sam's own `joined.readStates` is empty.
  - sam turns receipts on again (`readReceiptsOnAt` = now): sam's earlier `lastReadAt` doesn't count.
  - blocked either way: no `read_state`, and not in `readStates`.
  - `message_info` on alex's event-room message: `readBy` lists sam with `at`; `notYet` lists confirmed members who haven't read; in the community chat, `notYet` is null; on someone else's message, `forbidden`.
  - `audience` is 1 in a DM and the confirmed count minus the sender in the event room.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement.** Load `readReceiptsFrom` once per process (cached 60 s) from `GlobalSetting`. Add `readReceipts` and `readReceiptsOnAt` to `getUser` so `conn.state.user` carries them.
- [ ] **Step 4:** Run. Expected: PASS. Commit.

### Task 6: Link previews on the website

**Files:**
- Create: `lib/linkPreview.js`, `test/linkPreview.test.mjs`, `app/api/internal/link-preview/route.js`, `app/api/v1/link-preview/[id]/image/route.js`

**Interfaces:**
- Produces pure helpers:
  - `normaliseUrl(raw: string): string | null`: lower-case host, no fragment, drops `utm_*`/`fbclid`/`igshid`; null if not http(s).
  - `isBlockedHost(hostname: string): boolean`: localhost, `*.local`, `*.internal`, `*.lan`, and IPv4/IPv6 literals in loopback, private, link-local, CGNAT, unique-local, `0.0.0.0/8`, `::`, and IPv4-mapped forms.
  - `parsePreview(html: string, pageUrl: string): { title, description, siteName, imageUrl } | null`: `og:*` then `twitter:*` then `<title>`; resolves a relative `og:image`; trims title to 200 chars and description to 300; null with no title.
- Produces `ownPagePreview(url: URL): Promise<preview | null>` for `manchestergents.com`, `www.`, `dev.` and `uat.` hosts:
  - `/events/<slug>`: kind 'night', with the night name, the date sentence from `lib/tonight` and the cover URL.
  - `/members/<id>`: kind 'member', with the display name and avatar.
  - `/`, `/gallery…`, anything else: kind 'site', from `lib/og` defaults.
- Produces `getPreview(url: string, { fetch = globalThis.fetch } = {}): Promise<LinkPreview row | null>`. It returns a stored row if `fetchedAt` is under 7 days old; otherwise it fetches with `redirect: 'manual'` (checking `isBlockedHost` on every hop, ≤3 hops), a 5 s `AbortSignal.timeout`, `text/html` only and at most 512 KB read, then upserts by `url`.
- Produces `POST /api/internal/link-preview` with header `Authorization: Bearer ${LINK_PREVIEW_SECRET}` and body `{ url }`. It returns `{ preview: { id, url, kind, title, description, siteName, hasImage } | null }`: 401 without the secret, 400 for a bad URL.
- Produces `GET /api/v1/link-preview/<id>/image`. It fetches the row's `imageUrl` (same host guard, ≤5 MB, `image/*` only) and returns the bytes with `Cache-Control: public, max-age=604800, immutable`; 404 if none.

- [ ] **Step 1: Write failing tests** in `test/linkPreview.test.mjs`:
  - `normaliseUrl('HTTPS://Example.com/a?utm_source=x&b=1#top')` → `'https://example.com/a?b=1'`; `normaliseUrl('javascript:alert(1)')` → null.
  - `isBlockedHost` is true for 'localhost', '192.168.68.27', '10.1.2.3', '172.16.0.1', '127.0.0.1', '169.254.1.1', '100.64.0.1', '[::1]', '::ffff:192.168.1.1', 'fd00::1', 'nas.local', and false for 'example.com', '8.8.8.8'.
  - `parsePreview` reads og tags, falls back to `<title>`, resolves '/img.jpg' against the page URL, and returns null for HTML with no title.
  - `getPreview` with a stub `fetch`: a redirect to `http://192.168.68.27/` returns null and makes no second fetch; a 4th redirect returns null; a non-HTML response returns null.
- [ ] **Step 2:** Run `npm run test:unit`. Expected: FAIL.
- [ ] **Step 3: Implement** the helpers, the routes (`runtime = 'nodejs'`, `dynamic = 'force-dynamic'` for the internal route) and the own-page previews. Add `LINK_PREVIEW_SECRET` to `.env.example` and `documentation/ENVIRONMENTS.md` (name only).
- [ ] **Step 4:** Run `npm run test:unit`. Expected: PASS. Commit.

### Task 7: Link previews on the chat server

**Files:**
- Create: `chat-server/src/links.js`, `chat-server/src/previewClient.js`, `chat-server/test/links.test.js`
- Modify: `chat-server/src/store.js`, `chat-server/src/hub.js`, `chat-server/src/server.js`, `chat-server/test/messaging.test.js`

**Interfaces:**
- Produces `firstLink(body: string | null): string | null`. It finds the first `https?://…` or bare `domain.tld/…` (the same rule as the app's `splitLinks`), trimming trailing punctuation, and returns it with `https://` added if bare.
- Produces `createPreviewClient({ websiteUrl, secret, fetch }): (url) => Promise<preview | null>` (POSTs to the Task 6 route, 8 s timeout, never throws).
- `ChatHub` constructor gains `requestPreview` (optional). After `send` or `edit`, if `firstLink(body)` is set and the message isn't `previewRemoved`, it calls `requestPreview` without awaiting the reply. On success, `store.setPreview(messageId, previewId)` runs and `{ type: 'preview', roomId, messageId, preview }` is broadcast. An edit that removes the link clears `linkPreviewId` and broadcasts `preview: null`.
- Message objects gain `preview: { id, url, kind, title, description, siteName, imagePath: '/api/v1/link-preview/<id>/image' | null } | null`. It is null when `previewRemoved` is set.
- Produces request `{ type: 'remove_preview', messageId }`, for the sender only. It sets `previewRemoved` and broadcasts `preview: null`.
- `server.js` reads `WEBSITE_URL` and `LINK_PREVIEW_SECRET`. Without them, previews are off.

- [ ] **Step 1: Write failing tests** in `test/links.test.js`: `firstLink('see manchestergents.com/events/x.')` → `'https://manchestergents.com/events/x'`; `firstLink('no links')` → null; `firstLink('a https://a.com b https://b.com')` → `'https://a.com'`.
- [ ] **Step 2: Write failing tests** in `messaging.test.js` with a stub `requestPreview` returning a fixed preview:
  - after `send` with a link, both connections get `preview`;
  - `history` carries it;
  - `remove_preview` by the sender broadcasts null, and by anyone else fails `forbidden`;
  - editing the link out broadcasts null;
  - a stub that returns null broadcasts nothing.
- [ ] **Step 3:** Run. Expected: FAIL.
- [ ] **Step 4: Implement.** Then run. Expected: PASS. Commit.

### Task 8: Browser notifications (server side)

**Files:**
- Create: `chat-server/src/webPush.js`, `lib/webPushRelay.js`, `app/api/v1/web-push/route.js`
- Modify: `chat-server/src/store.js` (`pushTargets`), `chat-server/src/push.js`, `chat-server/src/server.js`, `chat-server/src/hub.js` (`onWebPush`), `chat-server/package.json` (add `web-push`), `lib/expoPush.js`, `lib/sessionVersion.js`, `chat-server/test/messaging.test.js`

**Interfaces:**
- `store.pushTargets(...)` returns the same recipients as today, as rows of either `{ kind: 'expo', userId, token }` or `{ kind: 'web', userId, endpoint, p256dh, auth }`. It takes a UNION over `PushToken` and `WebPushSubscription` with the same filters. `adminPushTargets()` does the same. Existing callers and the `sendPush(targets, msg)` signature are unchanged.
- `createPusher` (Expo) only sends `kind === 'expo'` targets (and treats a missing `kind` as expo for safety).
- Produces `createWebPusher({ store, publicKey, privateKey, subject: 'mailto:hello@manchestergents.com', log })`. It returns `sendPush(targets, { title, body, data })` for `kind === 'web'` targets, with payload `JSON.stringify({ title, body, url, tag })`. `url` is `/chat?room=<roomId>` when `data.roomId` is set, otherwise `data.path` or `/`; `tag` is `room-<roomId>`. A 404 or 410 from the push service deletes the subscription.
- Produces `toUsers(userIds, { title, body, path })` on the same object, for website-originated sends.
- `server.js` composes `sendPush = (t, m) => Promise.all([expo(t, m), web(t, m)])` and dispatches the NOTIFY `{ type: 'web_push', userIds, title, body, path }` to `web.toUsers`. Env: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`; web push is off if either is missing.
- Produces `POST /api/v1/web-push` (signed in, cookie session) with body `{ endpoint, keys: { p256dh, auth } }`. It upserts by endpoint with the user's id and user agent: 400 if the endpoint isn't https or the keys are missing. `DELETE /api/v1/web-push` with body `{ endpoint }` needs no sign-in, like push-tokens.
- `GET /api/v1/web-push` returns `{ publicKey }` from `NEXT_PUBLIC_VAPID_PUBLIC_KEY`.
- Produces `relayWebPush(userIds, { title, body, path })` in `lib/webPushRelay.js` (`notifyChat({ type: 'web_push', … })`). `pushToUsers` in `lib/expoPush.js` calls it for the same users without changing its return value, so the email-fallback checks are unchanged.
- `lib/sessionVersion.js` deletes the member's `WebPushSubscription` rows wherever it deletes their push tokens (and all rows on the global bump).

- [ ] **Step 1: Write failing tests** in `messaging.test.js`, seeding a `WebPushSubscription` for 'outsider' and making outsider a DM member:
  - a DM message to a browser-only member yields a target with `kind: 'web'`;
  - a muted room yields none;
  - a member online in the room yields none;
  - existing Expo push assertions still hold (`targets.filter(t => t.kind === 'expo')`).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement** the server side. Then run. Expected: PASS.
- [ ] **Step 4:** Implement the website route, relay and session cleanup. Run `npm run test:unit` and `npm run build`. Expected: PASS and a successful build. Commit.

### Task 9: App chat client protocol

**Files:**
- Modify: `mobile/src/lib/chatClient.js`, `mobile/src/context/ChatContext.js`
- Create: `mobile/src/lib/chatMerge.js`, `mobile/test/chatMerge.test.mjs`

**Interfaces:**
- Produces on `ChatClient`:
  - `react(messageId, emoji | null): Promise`
  - `reactions(messageId): Promise<people[]>`
  - `edit(messageId, body): Promise<message>`
  - `messageInfo(messageId): Promise<info>`
  - `removePreview(messageId): Promise`
  - `send(roomId, { …existing, replyToId })`. This exists; the optimistic message gains `replyTo` built from the local copy of the original.
- The client emits the existing event names plus `reaction`, `edited`, `preview` and `read_state`.
- Produces pure reducers in `chatMerge.js`, used by `ChatRoom.js`:
  - `applyReaction(messages, { messageId, reactions })`
  - `applyEdit(messages, message)`
  - `applyPreview(messages, { messageId, preview })`
  - `applyReadState(readStates, { userId, at })`. It replaces that user's entry, removes it when `at` is null, and never moves `at` backwards.
  - `optimisticReaction(summary, myEmoji | null, previousMine)`. It returns a new summary with counts adjusted.
- Consumes Tasks 2–7 protocol.

- [ ] **Step 1: Write failing tests** in `chatMerge.test.mjs`:
  - `optimisticReaction` from mine ❤️ to 😂 moves the counts (❤️ goes down by 1 and is removed at 0; 😂 goes up by 1, `mine` = '😂'), and applying the same server summary twice is idempotent;
  - `applyEdit` replaces the body and editedAt and keeps `reactions`;
  - `applyReadState` ignores an older `at`;
  - each reducer leaves other messages untouched.
- [ ] **Step 2:** Run `npm test` in `mobile/`. Expected: FAIL.
- [ ] **Step 3: Implement.** `ChatContext` exposes `user.readReceipts` from `ready`. Then run. Expected: PASS. Commit.

### Task 10: App reactions UI

**Files:**
- Create: `mobile/src/components/chat/ReactionBar.js`, `mobile/src/components/chat/ReactionPill.js`, `mobile/app/emoji-picker.js`
- Modify: `mobile/src/components/MessageBubble.js`, `mobile/src/components/MessageMenu.ios.js`, `mobile/src/screens/ChatRoom.js`, `mobile/app/_layout.js`, `mobile/package.json` (`npx expo install rn-emoji-keyboard`)

**Interfaces:**
- `ReactionBar({ mine, onPick(emoji), onMore() })`: the six quick emojis and a + (accessibility labels "React with heart" and the like, and "More emojis"). The current reaction is ringed in gold.
- `ReactionPill({ reactions, onPress })`: up to 3 emojis and the total, under the bubble's corner (right for mine, left for theirs), with a gold outline when `mine`. Hidden when `total` is 0. Accessibility label "Reactions: 2 heart, 1 laughing. Show who reacted".
- iOS: `MessageMenu.ios.js` puts the six as the first inline row of the context menu, plus "More emojis…". If the native menu can't show an inline row, use a "React" submenu, and state which in the commit message.
- Android: the bar sits above the bubble with the `ActionSheetHost` sheet opening under it. Pass `header` to `showActions` (a React node rendered above the title).
- `emoji-picker` route: formSheet (iOS) or modal (Android). It takes `messageId` as a param, shows `rn-emoji-keyboard` in dark theme with search and recently used (stored with `expo-secure-store` key `mg.emoji.recent`, 24 max), and calls `client.react` and goes back on pick.
- Tapping the pill opens `message-info` (Task 12) at its reactions section.
- Haptic `selectionAsync` on pick. Optimistic, via `optimisticReaction`.

- [ ] **Step 1:** Build the components and wire them in `ChatRoom.js` and `MessageBubble.js`.
- [ ] **Step 2:** Run `npm test` and the babel check (`npx expo export --platform ios` and `--platform android` into the scratchpad). Expected: tests pass and both bundles export.
- [ ] **Step 3:** Commit.

### Task 11: App replies and edits UI

**Files:**
- Create: `mobile/src/components/chat/ReplyQuote.js`, `mobile/src/components/chat/ComposerStrip.js`
- Modify: `mobile/src/screens/ChatRoom.js` (Composer gains a mode), `mobile/src/components/MessageBubble.js`

**Interfaces:**
- `Composer` gains `mode: { kind: 'reply', message } | { kind: 'edit', message } | null` and `onCancelMode()`. In edit mode, the text fills with the message body and Send calls `client.edit`. The draft is restored afterwards.
- `ComposerStrip({ mode, onCancel })`: "Replying to <name>" or "Editing message", with the first line, a thumbnail for photos, and a cancel button labelled "Cancel reply" or "Cancel edit".
- `ReplyQuote({ replyTo, mine, onPress })`: inside the bubble above the text. It shows "Message deleted" or "Message from someone you've blocked" when flagged, otherwise the sender name and 2 lines, or a "Photo" thumbnail, or "Location".
- Swipe right on a bubble row (RNGH `ReanimatedSwipeable`, or a Pan with an 64 pt threshold) starts a reply, with a reply icon revealed and a light haptic at the threshold. Not on system messages.
- Jump to the quoted message: if it's loaded, `scrollToIndex` and highlight for 1.2 s (gold tint fade). Otherwise call `loadOlder` until found or 5 pages loaded, then Alert "Couldn't find that message".
- Bubble meta shows "Edited" before the time when `editedAt` is set.
- The menu gains Reply (all messages), plus Edit and Remove preview (own messages, when applicable). Info is in Task 12.

- [ ] **Step 1:** Build and wire. Add a test to `chatMerge.test.mjs` for `buildReplyTo(message)` (export from `chatMerge.js`: `{ id, kind, sender, text: first 200 chars, imageUrl, deleted: false, blocked: false }`).
- [ ] **Step 2:** Run `npm test` and both exports. Expected: PASS. Commit.

### Task 12: App read receipts, Message info, the note and the switch

**Files:**
- Create: `mobile/src/lib/receipts.js`, `mobile/test/receipts.test.mjs`, `mobile/src/components/chat/ReceiptLine.js`, `mobile/app/message-info.js`, `mobile/src/components/chat/ReadReceiptsNote.js`
- Modify: `mobile/src/screens/ChatRoom.js`, `mobile/app/_layout.js`, `mobile/app/(tabs)/profile/index.js`, `mobile/app/(tabs)/chats/index.js`, `mobile/src/lib/api.js`

**Interfaces:**
- Produces `receiptLine({ message, roomKind, readStates, audience, myId, now }): { text, readers: number } | null`. It returns null for messages before `readReceiptsFrom`.
  - **DIRECT:** "Read 9.41pm", "Read yesterday", "Read Tuesday", or "Read 3 Jan", in the house date style from `format.js`, otherwise "Sent".
  - **GROUP and EVENT:** "Read by N", or "Read by everyone" when N ≥ `audience`, otherwise "Sent".
  - **COMMUNITY:** "Seen by N", otherwise "Sent".
  - Readers are the read states with `at >= message.createdAt` and `userId !== myId`.
- Only the latest of my own messages shows the line, and only if I have receipts on.
- `message-info` route (formSheet, title "Message info"): sections Reactions (from `client.reactions`), Read by (name and time), and Not read yet (hidden when null). Opened by tapping the receipt line, Info in my message's menu, or the reaction pill (scrolled to Reactions). For others' messages, only Reactions.
- `ReadReceiptsNote`: shown once in the Chats tab when `user.readReceiptsNoteSeen` is false. It's a sheet with the spec's sentence, a "Read receipts" `NativeSwitch` (on) and a Done button. Done calls `api.updateMe({ readReceipts, readReceiptsNoteSeen: true })` and `updateUser`.
- Profile gains a "Read receipts" switch row with the subtitle "Turn off to stop sharing when you've read messages. You won't see others' either."
- `api.updateMe(fields)` uses the existing `PATCH /api/v1/me`.

- [ ] **Step 1: Write failing tests** in `receipts.test.mjs`: the DM states (read, not read, read yesterday); group "Read by 2" and "Read by everyone" at audience 2; community "Seen by 42"; my own read is excluded; a message before `readReceiptsFrom` returns null.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement** `receipts.js`, then the UI. Run `npm test` and both exports. Expected: PASS. Commit.

### Task 13: App link preview card

**Files:**
- Create: `mobile/src/components/chat/LinkPreviewCard.js`
- Modify: `mobile/src/components/MessageBubble.js`, `mobile/src/screens/ChatRoom.js`

**Interfaces:**
- `LinkPreviewCard({ preview, mine, onPress })`: a picture (expo-image, `imagePath` resolved against `config.apiUrl`, 16:9, cover) when there is one, then the site name (footnote), the title (2 lines) and the description (2 lines). It sits inside the bubble under the text, in the bubble's colours (darker tint on mine, lighter on theirs).
- Press: our own URLs route inside the app (night → `eventHref`; member → `/member/<id>`); others go through `Linking.openURL`. Accessibility label "Link: <title>, <site>".
- The bubble's max width applies, and the card stretches to it.

- [ ] **Step 1:** Build and wire, with a placeholder while the picture loads.
- [ ] **Step 2:** Run `npm test` and both exports. Expected: PASS. Commit.

### Task 14: Website chat client, reactions, replies and edits

**Files:**
- Modify: `lib/chatClient.js`, `components/chat/ChatApp.js`, `components/chat/ChatApp.module.css`
- Create: `lib/chatMerge.js` (same reducers and tests as the app, ported), `test/chatMerge.test.mjs`, `components/chat/Reactions.js`, `components/chat/EmojiPicker.js`, `components/chat/ReplyQuote.js`; `package.json` (add `emoji-picker-element`)

**Interfaces:**
- The website `ChatClient` gains the same methods as Task 9 with the same names.
- Desktop: on hover, a message shows a small toolbar with React, Reply and More (icon buttons with aria-labels; no arrow glyphs).
- Touch: press and hold opens a bottom sheet with the quick row, Reply, Copy, Edit (own), Remove preview (own), Info (own), Report, Block and Delete. This mirrors the app's menu.
- `Reactions`: the pill, and a popover listing who reacted (a sheet on narrow screens).
- `EmojiPicker`: `emoji-picker-element`, lazy-loaded, dark CSS variables from the site's tokens, with recently used kept in `localStorage` key `mg.emoji.recent`.
- Composer: the reply and edit strip, Esc cancels, and ↑ in an empty box edits my last message (desktop only).
- Jump to the quote and highlight it, as in the app.

- [ ] **Step 1: Write failing tests** in `test/chatMerge.test.mjs` (the same cases as Task 9).
- [ ] **Step 2:** Run `npm run test:unit`. Expected: FAIL.
- [ ] **Step 3: Implement.** Run `npm run test:unit` and `npm run build`. Expected: PASS. Commit.

### Task 15: Website receipts, Message info, the note, the switch and previews

**Files:**
- Create: `lib/chatReceipts.js`, `test/chatReceipts.test.mjs` (a port of Task 12's `receiptLine` and its tests), `components/chat/ReceiptLine.js`, `components/chat/MessageInfoPanel.js`, `components/chat/ReadReceiptsNote.js`, `components/chat/LinkPreviewCard.js`
- Modify: `components/chat/ChatApp.js`, `app/profile/page.js`, `app/privacy/page.js`

**Interfaces:**
- Read is only sent while `document.visibilityState === 'visible'` and the window has focus. On `visibilitychange` or `focus` with the room open, send `read`.
- `MessageInfoPanel` is the side panel on wide screens and a sheet on narrow ones, with the same sections as the app.
- `ReadReceiptsNote` is a dialog the first time chat opens with `readReceiptsNoteSeen` false. It holds the same sentence, the switch and Done, and calls `PATCH /api/v1/me`.
- Profile: a "Read receipts" switch with the same subtitle as the app.
- Privacy page: the line "Members can see when you've read their messages, unless you turn read receipts off in your profile."
- `LinkPreviewCard`: the same content as the app. Own links use `next/link`; others use `target="_blank" rel="noopener noreferrer"`.

- [ ] **Step 1: Write failing tests** for `chatReceipts`. Run: FAIL.
- [ ] **Step 2: Implement.** Run `npm run test:unit` and `npm run build`. Expected: PASS. Commit.

### Task 16: Website service worker, notifications banner and offline page

**Files:**
- Create: `public/sw.js`, `components/ServiceWorker.js`, `components/chat/NotificationsBanner.js`, `app/offline/page.js`
- Modify: `app/layout.js`, `app/manifest.js` (add 192 and 512 icons if missing, `id: '/'`), the website sign-out handler (where `signOut` is called), `middleware.js` (serve `/sw.js` and `/offline` without the coming-soon gate)

**Interfaces:**
- `sw.js`:
  - `push` shows `self.registration.showNotification(title, { body, tag, data: { url }, icon: '/icons/apple-touch-icon-180x180.png' })`.
  - `notificationclick` focuses an open `/chat` tab and posts `{ type: 'open', url }`, or opens `url`.
  - `fetch` uses network first for navigations, falling back to the cached `/offline`.
  - `install` pre-caches `/offline`.
- `ServiceWorker` (client component in the layout) registers `/sw.js` when signed in.
- `NotificationsBanner` in chat: hidden if `Notification.permission` isn't 'default', if dismissed (`localStorage` `mg.notify.dismissed`), or if unsupported.
  - On iPhone or iPad Safari that isn't standalone, it shows "Add Manchester Gents to your Home Screen to get notifications" with brief steps instead.
  - The "Turn on notifications" button calls `Notification.requestPermission()`, then `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`, then `POST /api/v1/web-push`.
- Sign-out calls `DELETE /api/v1/web-push` with the current subscription's endpoint, then unsubscribes.
- `/offline`: on-brand, with "You're offline. Chat will reconnect when you're back online."

- [ ] **Step 1: Implement.** Run `npm run build`. Expected: success.
- [ ] **Step 2:** Locally (`npm run dev` against the dev database, read-only use), check in the built-in browser that `/sw.js` registers and the banner shows. Note: push itself can only be checked after Task 17's deploy.
- [ ] **Step 3:** Commit.

### Task 17: Roll out to dev and check everything live (gated)

**Files:** none new (env files on the N100, Worker secrets, KB article).

- [ ] **Step 1 (gate: ask Leo):**
  - Generate VAPID keys on the N100 (`npx web-push generate-vapid-keys`) and a 32-byte `LINK_PREVIEW_SECRET`.
  - Write them straight into chat-dev's env and the dev Worker's secrets (`wrangler secret put … --name mg-site-dev`, piped, never echoed).
  - Add `WEBSITE_URL=https://dev.manchestergents.com` to chat-dev and `NEXT_PUBLIC_VAPID_PUBLIC_KEY` to the dev build env.
  - Ask Leo to save the values in 1Password (**Homelab Env Files**), as the service account is read-only.
- [ ] **Step 2 (gate):** With Leo's OK, `npx prisma migrate deploy` against the dev database. First check that the host is the dev database (`manchester_gents_dev`). Expected: the one new migration applies, and `readReceiptsFrom` is set.
- [ ] **Step 3 (gate):** With Leo's OK, rebuild chat-dev only (`docker compose -p mg-chat up -d --build chat-dev`), then deploy the website to dev.
- [ ] **Step 4:** Build the app (iOS Release on both simulators, Android release on the emulator; commands in the KB). Sign in Alfie on iOS, Bertie on Android, and the admin test member in the built-in browser's own profile. Only the test members; not Leo's admin session.
- [ ] **Step 5: Live check**, recording each with a screenshot:
  - a reaction from each client shows on the other two;
  - a reply and its quote jump;
  - an edit, with "Edited" and the report history on `/admin/chat-reports`;
  - read receipts in the DM and a test group, including the note and the switch off and on;
  - a link preview for an external page and for a night;
  - a browser notification on desktop Chrome in the pane, if the pane allows it, otherwise a note that it's unchecked;
  - old app build compatibility (the build installed before this work on the Duo still sends and receives).
- [ ] **Step 6:** Update the KB article (`/Volumes/claude/kb/projects/manchester-gents-site.md`) with:
  - the new env names;
  - the web-push setup;
  - the preview fetcher;
  - the read-receipt launch rule, dated.

  Then commit the code and report to Leo with what's checked and what isn't.
