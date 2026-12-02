# Round 3: the website on a phone, in Safari

Date: 2 December 2026, about 00:05–00:40. Dev only (https://dev.manchestergents.com). No code was edited, nothing was committed or deployed.

**How it was done**
- Device: simulator **MG Review Duo 3** (CEF71C43-6B0B-4229-A765-BE44EA60D37D), Safari, driven by hand: open URL, tap, swipe, type, long-press.
  - **Closed** posture (outer screen 466×678 pt, Safari's web view about 382 pt wide): the phone. Most of the review was done here.
  - **Closed, landscape** (678×466 pt).
  - **Open** posture (951×669 pt) and **open, portrait** (669×951 pt).
- Personas: Jake (19, newcomer, signed out) and Alfie (a member). Alfie was played by **test member B** (`mg_e2e_bertie`, shown as "Bertie E2E"). The DM partner was test member A (`mg_e2e_alfie`).
- Motion was recorded with `simctl io recordVideo` and looked at frame by frame.

**Evidence** is in `/Volumes/claude/claude-501/-Users-leoleung--claude-spares-spare-ANNAy0/1d079569-6a51-460f-a809-20d58fadf0a0/scratchpad/review3/web-mobile/`. Paths below are relative to that folder:
- `NN-name.png`: full-resolution screenshots.
- `small/NN-name.jpg`: the same screenshots, reduced.
- `small/*-contact.jpg` and `small/lb-flash2.jpg`: frame strips from the clips.
- `clip-*.mp4`: the clips.
- `text/`: the visible text of each public page.

---

## 1. Coverage

✓ works · ✗ problem (see the findings) · — couldn't reach (the reason is given)

### Signed out (Jake)

| Page | What I tried |
|---|---|
| Header and menu | ✓ logo. ✓ "Join the club". ✓ Menu opens and closes (What's on, Photos, Sign in, Join the club). ✗ The cover credit draws over the open menu (M5). |
| Footer | ✓ What's on, plus link targets checked for Get the app, Community guidelines, Photography notice, Privacy, Delete account, Instagram and Contact (`mailto:`). |
| `/` | ✓ hero, "Join the club", "See past nights", "From recent nights" grid, "How an evening goes", "Get the app" (iPhone and Android buttons, "Chats also work on the website"). The saved home-page copy ("Suits on", "Stay for the full two hours") is a known item for Leo. |
| `/events` | ✓ hero and "Join the club". ✓ shelf of 11 past nights; tapping a tile opens the night. Eight tiles share one bokeh placeholder (L16). |
| Past night (`/events/2026autumn`) | ✓ "Sign in for the photos", "The evening" timeline, "Sign in to see them", "Directions" (Google Maps), "Last time here". ✗ Four blank circles above "40 came" (L1). |
| `/events/e2e-test-event` | ✓ "Count me in" jumps to "Before you come" with Sign in / Join the club. ✓ "Directions". |
| `/events/latest` | ✓ redirects (307) to `/events/2026autumn`. |
| `/events/2026autumn/photos` and `/events/latest/photos` | ✓ redirect to sign-in. ✗ The sign-in page doesn't say why you're there (L2). |
| `/members`, `/members/<id>`, `/dashboard`, `/chat`, `/notifications`, `/profile` | ✓ each redirects to `/login?redirect=…` and comes back after sign-in. ✗ No reason is given (L2). |
| `/guidelines` | ✓ reads well at 382 pt, no sideways scroll. |
| `/privacy` | ✓ the "How long we keep it" table fits at 382 pt. The `[controller name]` and `[Vercel…]` placeholders are Leo's to fill. ✗ open posture: jump links (L12). |
| `/delete-account` | ✓ "Sign in to delete your account". ✗ "MCR Gents app" next to "Manchester Gents app" (L9). |
| `/get-the-app` | ✓ both buttons, numbered steps, test-site note, "Sign in to request", "Not a member yet? Join". ✗ "tell us in the community chat" if you can't sign in (L10). |
| `/get-the-app/ios` | ✓ "Ask to join the test" scrolls to the request section. ✓ "Get TestFlight now" is present (not followed, since it is an App Store link). |
| `/get-the-app/android` | ✓ same layout, reads well. |
| `/photo-notice` | ✓ (text and top of page). |
| `/coming-soon` | ✓ redirects to `/` (maintenance is off). |
| `/login` | ✓ fields, Show, "Forgot your password?", "New here? Join the club", Safari's password prompts. |
| `/register` step 1 | ✓ errors appear on Continue, focus the first bad field and clear as you type. ✓ the summary disappears once all is fixed (round 2 #21 fixed). ✓ the right keyboard for each field (email, tel, Strong Password). ✓ the field stays above the keyboard. ✓ "I don't have Instagram" / "I do have Instagram". ✗ Continue doesn't take you to the top of the next step (M3). ✗ small copy issues (L3). |
| `/register` step 2 | ✓ "Choose a photo" opens Photo Library / Choose File; I cancelled. ✓ errors for both photo choices; "Not now" clears its error. ✓ Back keeps the answers and scrolls to the top. |
| `/register` steps 3–4 (the 18+ box, guidelines, photography notice) | — Not reachable: step 2 needs a reference photo upload, which the brief forbids. The text was read from the page HTML instead (`text/homeregister.txt`): six ticks plus the photography notice. |
| `/forgot-password` | ✓ layout and field. Not submitted. |
| `/reset-password` (no token) | ✓ renders the code and password fields. ✗ No way to ask for a code (L11). |

### Sign in (test member B)
- ✓ The email was typed. The password was pasted with a long-press and Paste.
  - `simctl pbcopy` did nothing on this device (the pasteboard stayed empty, even with a dummy value), so I used a workaround; see "Notes on the run".
- ✓ After sign-in, Safari offered "Save Password?". I chose Not Now.
- ✓ You land on `/`, signed in. The header shows a bell and "Bertie".

### Signed in (Alfie, a member)

| Page | What I tried |
|---|---|
| Member menu | ✓ What's on, Photos, Members, Chat, Your evenings, Notifications, Profile and settings, Sign out. ✗ The cover credit is drawn over it (M5). ✗ In landscape, Sign out sits behind Safari's toolbar (M4). |
| `/dashboard` ("Your evenings") | ✓ empty states, "See what's on", "See the members". |
| `/events/e2e-test-event` | ✓ Count me in → Before you come → "Show them" / "Hide them" → note typed (the keyboard leaves the field visible) → Count me in → You're going → "Open the event chat" → back. ✓ Give your place back → "Keep my place" → Give your place back → "Give it back". ✗ After Count me in you land below the confirmation (M1). ✗ There's no message after giving your place back (L8). |
| Night photos (`/events/2026autumn/photos`) | ✓ "See the photos", select a photo (the "1 selected / Download 1" bar), deselect. ✓ The viewer opens; › moves to the next photo; × closes it. ✗ There's no swipe, no count, the page behind scrolls, and the image arrives late so the layout jumps (M2). "Add your photos" was not used (no uploads). "Check for new photos" was seen. |
| `/members` | ✓ search (results only after the Search key: L14), the Everyone / New / Been to a night with you chips, a member tile. |
| `/members/<Alfie>` | ✓ "Message Alfie E2E" and "See what's on". ✓ Report opens a dialog with reasons, a note and Cancel. I cancelled; nothing was sent. ✗ With the keyboard open, the dialog's buttons are cut off (L13). |
| `/chat` | ✓ The list opens first on a phone. ✓ Search field, Active / Unread / Archived. ✓ "New chat" opens and Cancel closes it. ✓ Event chat (from the night page) and back. ✓ DM with A: typed, sent, deleted. ✓ Mute → Unmute. ✓ The "⋯" now shows on touch (round 2 #3). ✗ The message menus are cut off (H1). ✗ Composer and keyboard (M6). ✗ The chat list time after a delete (L5). |
| `/notifications` | ✓ empty state, "See what's on". |
| `/profile` | ✓ Edit photo and bio → bio changed and saved ("Bio saved.") → put back and saved → Done. ✓ "Add" (phone) → Cancel. ✓ Change password opens; Cancel. ✓ Delete your account opens; "Keep my account". ✓ The email switch off and on again (its text changes). "Add a photo" and reference-photo "Add" were not used (no uploads). ✗ The small items in L6. |
| Members-only parts of step 1 pages | ✓ `/` (Later this season), `/events` (Later this season), past night (faces and "See the photos"), get-the-app request form (filled from the account; not submitted, ✗ radio style, L10). |
| Sign out | ✓ from the menu; you land on `/` signed out. No message is shown. |

### Postures and orientation

| Check | Result |
|---|---|
| Closed, portrait (phone) | Everything above. No sideways scroll on any page. Dialogs fit when the keyboard is closed. |
| Closed, landscape | ✓ night page, Give your place back confirm. ✗ The chat page is taller than the screen, so the composer starts behind Safari's toolbar. ✗ The menu's Sign out sits behind the toolbar (M4). |
| Open, landscape (951×669) | ✓ night page (two columns), chat (two panes, Community chat selected), privacy (the sticky "On this page" sidebar stays put), register (cover left, form right). ✗ Privacy jump links (L12). |
| Open, portrait (669×951) | ✓ chat goes to one pane and keeps the open chat. |
| Fold and unfold mid-chat | ✓ the open conversation is kept. |
| Sticky parts | The only sticky part found is the legal pages' "On this page" sidebar. It stays put (open posture). The nav isn't sticky by design. |
| Keyboard | ✓ It doesn't hide the field in register, login, the note, search or the bio. ✗ In chat the whole page scrolls, so the chat header goes off screen (M6). ✗ In the report dialog it hides the buttons (L13). |

---

## 2. Findings

### High

**H1. Chat message menus are cut off on a phone. You can't see Delete, Report or Block for the last messages.**
- **Where:** `/chat`, any conversation, closed posture (382 pt web view). It happens in event chats and DMs.
- **Steps:** Send a message. Tap the "⋯" beside it.
- **What's wrong:**
  - **Your own message:** the menu opens to the *left* of the "⋯", which already sits near the left edge. The whole menu is off screen except a dark sliver 0–100 pt wide. The labels can't be seen.
    - I could only delete my test message by tapping the sliver blindly, which raised "Delete this message for everyone?".
  - **Someone else's message:** the menu opens *below* and to the right. For the last message it's hidden under the composer until you scroll the message list. Its right edge is cut, and "Report this message" wraps.
  - The round 2 fix made the "⋯" visible on touch, but the menu behind it still can't be used. Report and Block are the safety tools the guidelines point to.
- **Evidence:** `small/71-msg-menu.jpg`, `small/72-msg-menu-scrolled.jpg`, `small/73-msg-menu-clipped.jpg` (own message, sliver at bottom left), `small/74-after-blind-tap.jpg`, `small/76-their-msg-menu.jpg`, `small/77-their-menu-scrolled.jpg`.
- **Fix:** `components/chat/ChatApp.module.css:615-631`.
  - `.mine .menu > div { right: 0 }` pushes the menu off the left edge. Anchor it `left: 0` (opening over the bubble), or clamp it to the viewport.
  - Open it upwards (`top: auto; bottom: 100%`) when the message is in the lower half of `.messages`. `.messages` is `overflow-y: auto` (`:390-393`), so it clips anything that drops below.
  - Simplest on touch (`@media (hover: none)`): show the menu as a bottom sheet or a centred dialog.
  - Also use the site's ConfirmDialog instead of `window.confirm` for "Delete this message for everyone?" (L4).

### Medium

**M1. After "Count me in" you land below the confirmation. The button jumps while it's working.**
- **Where:** `/events/<slug>`, signed in, closed posture.
- **Steps:** Count me in, type a note, Count me in.
- **What's wrong:**
  - "Counting you in…" is wider than "Count me in", so "Not now" drops to a second line for a moment.
  - The panel then shrinks to "Adding you to the guest list…" and the page keeps its scroll position. When "You're going." arrives, its heading is above the top of the screen.
  - Jake sees "Who's coming: B Bertie" and "Give your place back" first, not the confirmation. He has to scroll up to read "You're going.".
- **Evidence:** `small/cmi-contact.jpg` (frames 7–13), `small/63-youre-going.jpg`, `small/64-youre-going-box.jpg`, `clip-count-me-in.mp4`.
- **Fix:** `components/EventSignupButton.js`.
  - Line 80 already scrolls `#rsvp` into view when the panel opens. Do the same when the place is confirmed: `scrollIntoView({ block: 'start' })` once the "You're going" panel renders, after line 259.
  - Give the submit button a stable width (`min-width`), or keep its label and show a spinner, so the row doesn't wrap at line 452.

**M2. Web photo viewer on a phone: no swipe, no count, the page scrolls behind it, and the controls jump when the image arrives.**
- **Where:** `/events/<slug>/photos`, tap a photo, closed posture.
- **What's wrong:**
  - **No swipe.** Swiping left or right on the photo does nothing; only the small ‹ › buttons work. Everyone swipes photos on a phone, and the app viewer does.
  - **No count.** "Photo 3 of 79" exists only in the `alt` text. The app shows "1 of 79".
  - **The page behind scrolls.** A vertical drag scrolls the page behind the open viewer, because `document.body.style.overflow = 'hidden'` doesn't lock scrolling in iOS Safari. The viewer shifts with it, and when you close it you're no longer where you were.
  - **Flash, then jump.** For the first frames after a tap, the viewer shows only the caption, × and › squeezed into a thin strip in the middle of a dimmed page. Then the image loads and everything jumps into place.
- **Evidence:** `small/84-lightbox.jpg`, `small/85-lightbox-swiped.jpg` and `small/86-lightbox-swiped2.jpg` (same photo after two swipes), `small/87-lightbox-dragdown.jpg`, `small/88-lightbox-next.jpg`, `small/lb-flash2.jpg` (frames 3–11), `clip-lightbox.mp4`.
- **Fix:** `app/events/[slug]/photos/EventPhotosClient.js:136-200`.
  - Add pointer or touch handlers for horizontal swipe (threshold about 50 px) that call `onPrev` / `onNext`.
  - Optionally, drag down to close, as in the app.
  - Show `photoLabel` visibly ("3 of 79") near the caption.
  - Lock scrolling with `position: fixed` on `body` (store and restore `scrollY`), or `overscroll-behavior: contain` plus `touch-action: none` on the overlay.
  - Give the `<img>` at :176 a reserved box (`aspect-ratio` from the photo's width and height, or the grid thumbnail shown first) so the caption and buttons don't jump.

**M3. Sign-up "Continue" leaves you at the bottom of the next step.**
- **Where:** `/register`, closed posture.
- **Steps:** Fill step 1, scroll to Continue, tap it.
- **What's wrong:**
  - Step 2 appears, but the view stays at the bottom: "Your public photo", the radio buttons, Back / Continue.
  - "Step 2 of 4", the heading and the reference-photo explanation are above the screen. Jake reads "Your public photo" without knowing that a private reference photo is needed first.
  - It happened twice. Back, by contrast, does return to the top.
- **Evidence:** `small/38-register-step2.jpg`, `small/39-register-step2-top.jpg`, `small/44-register-continue-again.jpg`.
- **Fix:** `components/AuthForm.js:232-235`.
  - `goToStep` only focuses the step line. On iOS Safari that didn't scroll it into view.
  - Add `document.getElementById(headingId)?.scrollIntoView({ block: 'start', behavior: 'smooth' })` after the step changes (in the `useFocusRequest` effect, or a `useEffect` on `step`). Use `preventScroll` on the focus call if needed.

**M4. In landscape on the phone, the chat page and the member menu are taller than the screen.**
- **Where:** closed posture rotated to landscape (678×466).
- **What's wrong:**
  - **Chat:** in a conversation, the composer starts mostly off the bottom, behind Safari's floating address bar. You have to scroll the page to type.
  - **Menu:** the member menu (8 items) runs past the bottom. "Sign out" sits behind Safari's toolbar until you scroll the page.
- **Evidence:** `small/122-landscape-dm.jpg` (composer cut at the bottom edge), `small/123-landscape-dm-scrolled.jpg`, `small/124-landscape-menu.jpg`, `small/125-landscape-menu-scrolled.jpg`.
- **Fix:**
  - **Chat:** `app/chat/page.module.css:3-4` uses `height: 100dvh`. In Safari with the floating toolbar, that includes the area under the toolbar, and the page still scrolls.
    - Pin the page with `position: fixed; inset: 0` (or `height: 100svh`).
    - Pad the composer by `env(safe-area-inset-bottom)` plus the toolbar's height.
  - **Menu:** in `components/NavBar.module.css:187-197`, add `max-height: calc(100svh - 90px); overflow-y: auto;` to `.menu`, and tighten item padding under `@media (max-height: 500px)`.

**M5. The cover credit is drawn on top of the open menu.**
- **Where:** every page with a cover (home, nights, events, auth, legal), signed in or out, every posture.
- **What's wrong:** "Cover: from a recent night" or "Cover: 2026 Autumn Event" shows through the menu panel, over "What's on".
- **Evidence:** `small/01-guest-menu-open.jpg`, `small/49-member-menu.jpg`.
- **Fix:** `components/night/Cover.module.css:73-88`.
  - `.top` (which holds the nav) and `.credit` are both `z-index: 3`. The credit comes later in the DOM, so it wins.
  - Set `.top { z-index: 4 }`, or `.credit { z-index: 2 }`.
  - Separately, for a guest the credit is meaningless. Consider hiding it for signed-out visitors, or on phones.

**M6. The chat composer on a phone.**
- **Where:** `/chat`, a conversation, closed posture.
- **What's wrong:**
  - **The header goes.** Opening the keyboard scrolls the whole page, so the chat header (back, name, Mute) disappears. You can't see who you're writing to while typing.
  - **The keyboard closes.** After Send it closes, so a second message needs another tap.
  - **The placeholder is cut.** The input sits between two 44 px icons and Send, so the placeholder wraps and is clipped: "Message the E2E test event (ignore)", "Message Alfie E2E". A long typed message is about four words per line.
- **Evidence:** `small/65-event-chat.jpg`, `small/67-dm-alfie.jpg`, `small/68-dm-keyboard.jpg`, `small/69-dm-typed.jpg`, `small/70-dm-sent.jpg`.
- **Fix:** `components/chat/ChatApp.js`.
  - Keep the chat header fixed inside the fixed page (see M4). Size the page to `visualViewport.height` while the keyboard is open, or use `interactive-widget=resizes-content` in the viewport meta.
  - Refocus the input after a successful send.
  - Shorten the placeholder to "Message" or "Write a message" (`ChatApp.js:1012`).
  - Put the camera and location icons in one "+" button on narrow screens.

**M7. Sign-up says "Monthly nights out across Manchester", and phones don't see the line at all.**
- **Where:** `/register`.
- **What's wrong:**
  - The line under "Join the club." says "Monthly nights out across Manchester…". `/events` shows quarterly nights (Jan, Apr, Jul, Oct), all at The Lodge. Round 2 noted that "Monthly" had gone; it is back.
  - On a phone the line is hidden (`display: none`), so Jake gets no word about what he's joining or how long it takes.
- **Evidence:** `small/131-open-register.jpg` (open posture), `small/27-register-top.jpg` (phone, no line).
- **Fix:**
  - `lib/authNight.js:66`: use Leo's wording for frequency and place. This is the owner's call; until then, drop "Monthly" and "across Manchester".
  - `components/AuthShell.module.css:128-130`: show `.sub` on phones, perhaps smaller.

### Low

1. **L1. Signed out, a past night shows four blank circles above "40 came".**
   - Where: `/events/2026autumn`, signed out.
   - The anonymous face stack is meant to hide faces, but it reads as broken images.
   - Evidence: `small/08-past-night-top.jpg`; compare the signed-in `small/81-past-night-member.jpg`.
   - Fix: at `app/events/[slug]/page.js:178-179`, drop the stack for guests. Keep "40 came".
2. **L2. Sign-in doesn't say why you were sent there.**
   - Tapping a members-only link (photos, members, chat) lands on "Good to see you again. Sign in. Welcome back."
   - It has no reason, and it speaks to Jake as if he's been before.
   - Evidence: `small/11-photos-signed-out.jpg`.
   - Fix: in `app/login/page.js`, when `redirect` is set, say "Sign in to see the photos from 2026 Autumn Event. Not a member yet? Join the club." Use neutral words ("Sign in") when there's no history.
3. **L3. Sign-up details.**
   - "Use at least 8 characters." appears twice, as the hint above the field and the error below it (`small/37…`, `small/35-register-empty-continue.jpg`).
   - "Off: members see only your **preferred name**", but there's no preferred-name field. It means the first name.
   - The errors say "private reference photo" and "Choose a **profile** photo", while the labels say "Reference photo" and "Your **public** photo" (`small/41-register-step2-errors.jpg`).
4. **L4. Deleting a chat message uses the browser's `window.confirm`.** The rest of the site uses its own ConfirmDialog. Evidence: `small/74-after-blind-tap.jpg`.
5. **L5. The chat list shows a misleading time.**
   - After I sent and deleted a message (and muted and unmuted), the Alfie DM shows "12.28am" with the preview "E2E after unblock", which is Tuesday's message.
   - Evidence: `small/115-closed-chat-fresh.jpg`.
   - Use the time of the message shown in the preview.
6. **L6. Profile on a phone.**
   - The bio box is squeezed into a narrow column beside the avatar (`small/94-bio-typed.jpg`).
   - "Phone" and "Phone (optional)" are both shown as labels. "Add" doesn't move focus into the field (`small/99-phone-add.jpg`).
   - Change password has no "Forgotten it?" link and no Show buttons (`small/102…`).
   - Delete your account repeats "This removes your profile… It can't be undone." twice, then "Delete your account? This can't be undone." (`small/105-delete-buttons.jpg`).
   - "The five things every member agrees to" doesn't match sign-up, which has six ticks (18 or over was added).
7. **L7. Photos page.**
   - The select circles are still unexplained (round 2 #21).
   - The bar says "Download 1" while the viewer says "Save photo". Use one word.
8. **L8. No message after giving a place back.** The panel just vanishes (round 2 #20, still open on the web). Evidence: `small/119-landscape-given-back.jpg`.
9. **L9. Names differ.**
   - The web chat says "New chat"; the app says "New message".
   - `/delete-account` says "In the MCR Gents app" right after "the Manchester Gents app" (store-name decision pending).
10. **L10. Get the app.**
    - "If you can't sign in, tell us in the community chat" is circular: the chat needs you to be signed in. Use "email hello@manchestergents.com".
    - On the request form the unselected "Android" radio is a solid black dot, which looks selected (`small/126-radio.png`). This comes from `accent-color` on a native radio in dark mode (`app/get-the-app/page.module.css:213`). Style it like the sign-up radios.
11. **L11. `/reset-password` without a code** has no "Ask for a new link" route to `/forgot-password`. The password hint is a placeholder here but a line above the field on sign-up. Evidence: `small/46-reset-notoken.jpg`.
12. **L12. Privacy, open posture.**
    - Tapping "How long we keep it" in "On this page" lands with the heading under Safari's re-expanded toolbar.
    - The gold marker stays on "What we keep and why".
    - Evidence: `small/130-open-privacy-anchor.jpg`.
    - Fix: add `scroll-margin-top` to the section headings, and update the active item on hash change.
13. **L13. The report dialog with the keyboard open.**
    - Typing in "Anything else the team should know?" pushes Send and Cancel below the dialog's bottom edge. You must dismiss the keyboard to send.
    - Evidence: `small/58-report-keyboard.jpg`.
    - Fix: let the dialog body scroll and keep the buttons in a sticky footer.
14. **L14. Members search works only when you press Search.** Nothing filters as you type, and nothing tells you so. Evidence: `small/53-members-search.jpg` and `small/54-members-search-submit.jpg`.
15. **L15. Repeats on the night page (round 2 #15, still there).**
    - "You're going" appears in the cover aside and again as the box heading.
    - "Open the event chat" appears in the hero and in the box (open posture).
    - Evidence: `small/111-open-e2e-2.jpg`.
16. **L16. Eight of eleven past-night tiles share one bokeh placeholder.** It's a run of identical tiles on `/events`. Evidence: `small/07-events-list2.jpg`.

### Confirmed fixed since round 2 (on a phone)
- Round 2 #3: the chat "⋯" is always visible on touch. The menu behind it is H1.
- Round 2 #7 and #8: one "Before you come" step, with one note wording ("…step-free access, or it's your first night. Please don't share medical details.").
- Round 2 #11: "Other way to reach you (optional)", placed under Phone.
- Round 2 #13 (web): the viewer date reads "24 October 2026".
- Round 2 #21: the "Please check the highlighted fields." summary clears once the fields are fixed.
- Round 2 L8: wide chat opens with Community chat selected.

---

## What was changed and put back

All of these belong to test member B and test data:
- **Place at "E2E test event (ignore)"**: counted in with the note "Round 3 review test note", then given back (closed landscape). The page then showed "No one has said they're coming yet.", and B dropped out of that night's chat.
- **DM with test member A**: sent "Round 3 web review test message, please ignore", then deleted it for everyone. It's gone from the thread.
- **DM mute**: Mute, then Unmute. It ends on "Mute" (not muted).
- **Bio**: added " R3" and saved ("Bio saved."). Then removed the 3 characters and saved again. The bio is back to the original 38 characters, "Automated test account. Please ignore.".
- **Email switch** ("Emails about nights and club news"): off, then on again.
- **Photo selection**: one photo selected, then deselected.

Not done, on purpose:
- No report was sent; the dialog was cancelled.
- No password was changed; the form was cancelled.
- No account was deleted; "Keep my account" was used.
- Nothing was uploaded; the picker was cancelled.
- The sign-up form was not submitted. It was left at step 2 with dummy data (`jake.review3@example.com`).
- No app-access request was sent.
- No message was sent anywhere except the DM with test member A.

**Device state at the end:**
- Hinge open at 180°, portrait (669×951).
- Safari signed out.
- The simulator's clipboard holds the word "Monthly".
- About 15 Safari tabs are left open, because each `open_url` opens a new tab.

## Notes on the run (for Leo)
- **Simulator clipboard.** `xcrun simctl pbcopy` and `pbsync` did nothing on this simulator; the device pasteboard stayed empty even with a dummy value. To get the password onto the simulator without printing it:
  - I wrote a one-button page to a private scratch folder, reading the value with `sed`.
  - I served it on 127.0.0.1 for about a minute. The page called `navigator.clipboard.writeText`.
  - I then stopped the server, deleted the file and closed the tab.
- **The password was briefly on screen.** iOS's keyboard suggestion bar showed the clipboard as "Paste from Safari" in one screenshot. I deleted that screenshot at once and didn't write the value anywhere.
- **Mac clipboard.** While testing `pbsync` I put a dummy value ("abc") on the Mac's own clipboard. Whatever was there before is gone.

---

## 3. Summary

On a phone the public site reads well. No page scrolls sideways. The keyboard never hides a form field. Sign-up errors behave. The booking flow is one clean step with the right words.

What breaks the phone experience is a handful of interaction details:
- The chat message menus open off screen, which hides Delete, Report and Block (H1, the one to fix first).
- The photo viewer doesn't swipe, scrolls the page behind it, and jumps when the image arrives (M2).
- Two flows leave you at the wrong scroll position: "You're going" lands above the screen (M1), and sign-up's Continue lands at the foot of the next step (M3).
- Landscape and Safari's floating toolbar push the chat composer and the menu's Sign out off screen (M4).
- The cover credit is drawn over the open menu on every page (M5, a one-line z-index fix).

The copy item Leo needs to decide is "Monthly nights out across Manchester" on sign-up (M7). Phones don't show that line at all.
