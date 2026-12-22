# Launch features: design (2026-12-22)

Go-live is 1 January 2027 (`documentation/LAUNCH-TODO.md`). On 22 Dec Leo decided: sign-up gets an **email check only**, and mute, @mentions and search inside a chat are built **without mock-ups, following iMessage/WhatsApp**, in the navy/gold theme. Screenshots go to him in the morning. Everything not settled by those answers was decided here by Claude and is marked *(call)*.

Rules that hold throughout:
- the website (Next.js on Cloudflare Workers), the chat server (`chat-server/`), the app (`mobile/`) and Prisma share one schema;
- old app builds must keep working: new fields are optional and new request types are additive;
- read receipts and the "read only when the chat is in front" rule stay as they are.

## 1. Email check at sign-up

**Why:** today anyone can register with any address, and a bad address can still take a place (round 1 architect review).

- `User.emailVerifiedAt DateTime?`. The migration sets it to `createdAt` for every existing member (and placeholder), so nobody is locked out *(call)*.
- **Sign-up** works as now, then sends "Confirm your email" (same layout as the other emails, `lib/emailLayout.js`). It carries a link to `/verify-email?token=…`:
  - 48-hour, single-use token, stored hashed, like the password-reset token (follow that pattern);
  - the welcome email moves to after confirmation *(call)*.
- **Until they confirm**, a member can sign in, but:
  - the website shows a full-page "Check your email" screen with "Send it again" (rate-limited), "Change email address" and "Sign out";
  - the app shows a screen with the same choices, which re-checks when the app comes back to the front and when the link is opened. The page the link opens offers "Open the app".
- The server enforces it, not just the screens: RSVP, the chat token, the members wall/profiles and uploads answer 403 `{ error: 'email_unverified' }` *(call)*. Sign-in, `/api/v1/me`, resend, change email, delete account and sign out still work.
- **Changing your email** (profile) sets `emailVerifiedAt` to null and sends a new confirmation to the new address *(call)*: otherwise the check could be bypassed.
- Admin approval / beta gating stays exactly as it is today: Leo chose "email check only", so no new approval step is added and the existing beta flow is untouched *(call)*.
- Test members: the e2e setup (`e2e/setup.mjs`) marks them verified.

## 2. Security headers (website Worker)

On every response (Next `headers()` or middleware, whichever OpenNext honours; check that the deployed response carries them):
- `Strict-Transport-Security: max-age=31536000; includeSubDomains`, with no `preload` *(call)*;
- `X-Content-Type-Options: nosniff`;
- `Referrer-Policy: strict-origin-when-cross-origin`;
- `X-Frame-Options: DENY`;
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`;
- **`Content-Security-Policy`** built from what the site actually loads:
  - `default-src 'self'`; `script-src 'self' 'unsafe-inline'` (Next's inline bootstrap; nonces don't fit OpenNext caching, *(call)*); `style-src 'self' 'unsafe-inline'`;
  - `img-src 'self' data: blob:` plus the Pinstripe API host and the link-preview image path;
  - `connect-src 'self'` plus the stage's chat server (`wss://chat-dev…`, `chat-uat…`, `chat…`) and the Pinstripe API host;
  - `font-src 'self' data:`; `worker-src 'self'`; `manifest-src 'self'`;
  - `frame-ancestors 'none'`; `base-uri 'self'`; `form-action 'self'`; `object-src 'none'`.
  - Hosts come from the stage config, not hard-coded per environment.
- Check: every page in `web-pages.e2e` loads with no CSP violations (Playwright `console` and `securitypolicyviolation`), and chat, uploads, the photo viewer, link previews and web push still work.

Also confirm that an admin is alerted when a chat report comes in (Apple 1.2: act within 24 hours). If not, add it with `notifyAdmins` (push plus email, like other admin alerts).

## 3. Mute

This already exists: per chat (`ChatRoomMember.muted`), "Mute notifications" in the app's chat menu, Mute/Unmute on the website, no pushes and no badge count while muted. To finish it:
- **Sync live:** a mute or unmute is sent to all of that member's open connections (other phones and browsers), and their chat lists update without a reload.
- **Mentions get through** (WhatsApp): a push for a message that @mentions you even when the chat is muted. Announcements already get through.
- **Show it:** a small bell-slash next to the time in the chat list (app and website), and a muted chat's unread count in grey instead of gold, like WhatsApp *(call)*. Muting stays on/off, like iMessage's "Hide alerts", with no 8-hour/week options *(call)*.

## 4. @mentions

Groups, night chats and the community chat only, not DMs (WhatsApp) *(call)*. No `@everyone`: admins have announcements *(call)*.
- **Message shape:** `body` keeps the visible text (`@Alfie hi`). New optional field `mentions: [{ userId, offset, length }]`, with offsets in UTF-16 code units over `body`; the slice must start with `@`.
  - The server checks each one: the slice exists, the user can read this chat, and they haven't blocked or been blocked by the sender. It drops any that fail, quietly.
  - Stored as JSON on `ChatMessage.mentions` (nullable). Editing re-sends `mentions` and the server re-validates.
- **Picker:** typing `@` at the start of a word opens a list above the composer (app) or a popover (website) of people in the chat, filtered as you type: avatar, display name and handle, at most 6 rows.
  - For groups it comes from the member list; for night and community chats, a new request `mention_candidates { roomId, q }` returns up to 8 people who can read the chat.
  - Choosing one inserts `@Display Name ` and records the mention. Backspacing into a mention removes the whole mention (iMessage).
- **In the bubble:** mentions are bold gold. A mention of you also gets a subtle gold underline *(call)*.
- **Push:** "Alfie mentioned you in E2E test group" (body: the message), even when muted.
- **Chat list:** a gold `@` badge on a chat with an unread message that mentions you (WhatsApp). `rooms` gains `unreadMentions`.
- Old builds see the plain text. Nothing breaks.

## 5. Search inside a chat

- **Server:** a new request `search { roomId, q, before? }`.
  - It returns up to 30 matching messages, newest first: case-insensitive substring over `body`, at least 2 characters.
  - It leaves out deleted messages, anything before the member's visibility start, and messages from people the member has blocked.
  - Paging is by `before` (a message id).
- **Jump:** loads the history around a message (reuse what the reply-quote jump uses; add `history { around }` if it doesn't exist), scrolls to it and flashes it gold for about 1 s.
- **App:** "Search" in the chat's menu and in chat info opens a search screen:
  - a search field at the top (native header search bar), with results listed by sender, highlighted snippet and date (WhatsApp's in-chat search, as a list);
  - tapping a result goes back to the chat at that message;
  - empty, "no results" and loading states.
- **Website:** a "Search" button in the chat header opens a side panel (like Message info), with the same results. Clicking one jumps to it. Keyboard: Ctrl/⌘-F inside a chat opens it *(call)*, Escape closes it.

## Order and checks

Build order:
1. security headers + report alerts;
2. email check;
3. mute + mentions;
4. search.

Each part gets tests where the repo already tests that layer: `chat-server` `node --test` with the test DB, website `test:unit`, mobile `npm test`. After that, a task review. The controller deploys to dev, runs migrations on the dev DB only (host checked), runs the e2e suite, and rechecks on the simulators, the emulator and a headless browser, with screenshots for Leo.
