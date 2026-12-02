# Round 3: the iOS app as a member

Reviewer slice: the dev build of the app (MCR Gents, `com.manchestergents.app.dev`) on the approved iPhone Duo simulator `30FE1C2A-CFA8-4DE1-8C75-2FF0FA964FCC` (iOS 27.2 runtime; open 669×951pt, closed 678×466pt, landscape 951×669pt). 2 December 2026, 00:07–00:46. I signed out first and checked every signed-out screen, then signed in as test member A (Alfie) with `scripts/sim-sign-in.sh`.

I reviewed as the designer and as the everyday users (Jake 19, Mark 45, Alfie, Graham 60), using the `iphone-duo`, `expo-native-ui`, `expo-router` and `expo-animation` skills. I didn't re-report anything round 1 or 2 lists as fixed unless it has come back.

**Evidence:** everything is in the scratch folder `/Volumes/claude/claude-501/-Users-leoleung--claude-spares-spare-ANNAy0/1d079569-6a51-460f-a809-20d58fadf0a0/scratchpad/review3/app-member/`.
- `s-NN-*.jpg`: screenshots scaled to 1px = 1pt, so the coordinates below are in points.
- `NN-*.png`: full-size screenshots.
- `clips/*.mp4`: screen recordings, plus contact sheets (`*-tile.jpg`) of their frames.

**Two notes for whoever runs these reviews:**
- **Member A was shared.** Another reviewer was using member A on the e2e night at the same time. While I was in the RSVP flow, someone else took the place and then gave it back (F2). In parallel runs, give each reviewer their own test member.
- **Simulator screenshots lag.** They often trail the screen by 1–2 s, so I waited before every shot. The simulator tool can't double-tap: its taps arrive more than 300ms apart.

## 1. Coverage

✓ works · ✗ problem (see the finding) · — couldn't reach, with why

**Signed out**
| Screen | Controls tried |
|---|---|
| Sign out (Profile) | Sign out row ✓, confirm alert ✓ (destructive in red), lands on Welcome ✓ |
| Welcome | Join the club ✓, Sign in ✓, Community guidelines ✓ (sheet, no Close button ✗ L7), Privacy policy ✓ (headings render as body text ✗ L8) |
| Sign in | Back ✓, empty submit ✓ ("Enter your email…"), labels stay visible ✓, keyboard + Done bar ✓, return key moves to the password field ✓, Forgot your password ✓ (doesn't carry the typed identifier ✗ L1), Join the club ✓ |
| Forgot password (sheet) | Cancel ✓, empty submit ✓ validation, autofocus ✓. Not submitted. |
| Register step 1 | Empty Continue ✓ (errors under each field), live clearing of errors ✓, Show full name switch ✓ (Preferred name appears), fields fill ✓. The focused field hides under the keyboard ✗ (F4). iOS offers "Save Password?" on Continue ✗ (F7). |
| Register step 2 | Instagram switch ✓ (swaps fields), validation ✓, in-page Back ✓ |
| Register step 3 | Add photo → dialog → library picker → closed without picking ✓, "Please add a reference photo" ✓ |
| Register steps 4–5 | — needs a reference photo upload, which the brief rules out |
| Leaving Join | Header back → "Leave without joining?" ✓. "Keep going" removes the header for good ✗ (F1). Edge swipe → Leave ✓. |

**Member screens**
| Screen | Controls tried |
|---|---|
| Home | Scroll ✓, night strip → night page (in tab) ✓, past shelf ✓, Community chat row, footer links ✓, pull to refresh (no spinner visible ✗ L14), bell ✓ |
| What's on (split, open) | Coming up ✓, past tile → past night in pane ✓, See the photos ✓, tab switch with no slide ✓ |
| Night page (e2e) | Count me in ✓, Before you come sheet ✓, Read them again (stacked sheet) ✓, note field + keyboard ✓, You're going ✓, Add to calendar (system editor, cancelled) ✓, Done ✓, Open the event chat ✓, Give your place back → confirm → done ✓. The error path says "booked" ✗ (F2). Directions — skipped: it would leave the app for Maps. |
| Gallery | Grid ✓, Select mode ✓ + cancel, Add photos → picker → credit sheet → "someone else" → Cancel ✓ (nothing uploaded) |
| Photo viewer | Open ✓, swipe between photos ✓, tap hides and shows the bars without moving the photo ✓, drag the strip to scrub ✓, tap a thumbnail ✓ (the strip doesn't re-centre ✗ L13), pinch zoom ✓, drag while zoomed pans and doesn't close ✓, pinch back ✓, double-tap — (the tool can't send one), Share ✗ (F6), Save ✓ (permission denied → helpful "Open Settings" alert ✓), Report sheet ✓ + Cancel, drag down to close ✓. Title pill illegible ✗ (F5). |
| Deep link `mcrgents.dev://gallery/cmhe6m5sq000badab13ujnzp7` | ✓ opens on the root stack: no tab bar, shorter cover band (L15) |
| Members wall | Search ✓, the search X leaves the filter applied ✗ (F3), New chip ✓, Everyone ✓ |
| Member profile (Bertie) | Message Bertie ✓ (pushes a second copy of the chat ✗ M10), Report ✓ + Cancel, Block → confirm → Cancel ✓ |
| Own profile as others see it | ✓ |
| Chats list (split) | Active/Unread/Archived ✓, empty states ✓, New message ✓, select row ✓. The row doesn't update after send or delete ✗ (M6). |
| Event chat | Long-press → native menu ✓, Report this message sheet ✓ + Cancel, "…" menu ✓, Report a message submenu (identical entries ✗ L10), Chat info ✓ (icon under the header ✗ M4; "Report this message" row ✗ M5) |
| Direct chat with B | Typed, sent "Round 3 review test, please ignore" ✓, long-press own message → Delete → confirm ✓ (gone). The list doesn't jump to the new message ✗ (M6). Keyboard motion ✗ (M3). The pane "…" is an alert, not a menu ✗ (M9). |
| New message | Search ✓, New group ✓ (sheet has no Cancel ✗ M8), dismissed before creating ✓ |
| Notifications | Unread/Read chips ✓, empty states ✓ (they contradict each other, L12), back ✓ |
| Profile | Add a photo → dialog → Cancel ✓. Edit photo and bio ✗ (F8). See your profile as others do ✓, Find a member ✓, Change (name/phone/other)/Replace all open the same sheet at the top ✗ (M7). Read it again / Read them again ✓, emails switch off/on ✓ (the row jumps ✗ L5), Privacy policy ✓, Sign out ✓ |
| Edit profile | Bio changed and saved ✓, then put back ✓. Saved alert + extra tap (L4). The field sits under the keyboard ✗ (F4). |
| Change password | Fits ✓, empty validation ✓, Reset by email → pre-filled reset sheet ✓ → Cancel ✓. Not submitted. |
| Delete account | Opened ✓, button disabled until a password is typed ✓, full-height sheet with empty lower half (L6). Not submitted. |
| What's new (`mcrgents.dev://whats-new`) | Opens "Add a profile photo" ✓, swiped away without choosing (no data change) |
| Upload credit | Reached via Add photos (above) ✓ ("Add 1 photo… Add them", L11) |
| Tab stacks | Home → night ✓; What's on → night/gallery ✓; Chats → chat/profile/chat ✓; Profile → wall/profile ✓. Back from each ✓. Every tab keeps its stack and scroll when switching ✓. |

**Postures and sizes** (Duo simulator, iOS 27.2, dev build)
| Configuration | Result |
|---|---|
| Closed (678×466, rail on the left) | Home ✓, What's on ✓ (open pane pushed ✓, "Coming up" under the large title ✗ M1), gallery ✓, chat ✓ + keyboard ✓, Profile ✓ |
| Half open 110° | Profile ✓, Chats split ✓ (same layout as open portrait) |
| Open → closed → open | Selection kept ✓. Unfolding shows the full-width chat, then an animated pop ✗ (M2). |
| Open landscape (951×669, rail on the right) | Chats split ✓, What's on split ✓ (tile text cut, L16). Mid-rotation frame overlaps, then settles ✓. |
| Largest text (AX XXXL) | Home ~ (hierarchy inverts), night page ✗ (credit overlaps the button), Chats ✗ unusable split, Profile ✗ narrow column (F9). Back to `large`: the chat bubbles keep the huge size ✗ (M11). |
| Finished | Hinge open 180°, portrait, text size `large` ✓ |

**Clips recorded** (`clips/`):
- `push-pop-tabs.mp4`: tab switches, push and pop.
- `viewer-open.mp4`, `viewer-close.mp4`: the photo viewer, open, swipe, strip, zoom, share, save, report and drag to close.
- `rsvp-flow.mp4`, `rsvp-flow2.mp4`: the RSVP flow.
- `chat-keyboard.mp4`, `chat-scroll.mp4`: the chat keyboard and scrolling.
- `posture-outer2.mp4` (fold), `posture-inner2.mp4` (unfold), `posture-inner.mp4`: posture changes.
- `home-pull.mp4`: pull to refresh.

## 2. Findings

### Critical
None.

### High

**F1. Join: after "Keep going", the header and back button vanish for good**
- **Where:** Register, any step, open display.
- **Steps:** Type anything, then tap the header back button. The "Leave without joining?" alert shows, and the header (back button and "Join") has already gone. Tap **Keep going**: the header never comes back. On step 1 there's no in-page Back either, so the only way out is an edge swipe, which Graham won't know.
- **Evidence:** `s-33-register-header-back.jpg` (header gone behind the alert), `s-34-register-keep-going.jpg`, `s-36-register-back-step1.jpg` (step 1 with no way back). `s-37-register-edge-swipe.jpg` shows the edge swipe brings the header back.
- **Cause:** `usePreventRemove` (`mobile/app/register.js:50`) blocks the native back button's pop, but the native header has already animated out. This is a known react-native-screens behaviour.
- **Fix:** While `typed`, hide the native back button (`headerBackVisible: false`) and render your own `headerLeft` that calls the same confirm. Keep `usePreventRemove` only for the swipe gesture, or set `gestureEnabled: false` while typed.

**F2. Count me in: "You have already booked this event" when the page shows Count me in**
- **Where:** Night page → Before you come → Count me in.
- **What happened:** Another session (another reviewer on the same test member) had counted me in after my page loaded. The app answered "Couldn't save your place. You have already booked this event."
  - It uses **"booked"**, which members must never see.
  - It calls success an error.
  - The page underneath still said Count me in until I closed the sheet.
- Later, the place was given back elsewhere while I had the night chat open. The app then said "You've left this chat. You gave your place back". That's handled well, but "You gave…" isn't true when it happened on the website.
- **Evidence:** `s-48-youre-going.jpg`, `s-50-event-after-cancel-sheet.jpg`, `s-59-chatinfo-report.jpg`.
- **Fix:**
  - `lib/rsvp.js:51`: treat "already confirmed" as success, by returning the existing signup (idempotent) or a 409 with `{ status: 'CONFIRMED' }`.
  - `mobile/app/rsvp.js:66-69`: on that reply, show "You're going" and refresh the night.
  - Reword any server message that reaches members: "You're already on the list for this night."
  - Chat: "You're no longer going to this night, so you've left its chat."

**F3. Members wall: closing search leaves the results filtered, with an empty field**
- **Where:** Profile → Find a member, open display.
- **Steps:** Search "bert", then tap the round **X** next to the field. The field empties, but the wall still says "6 members match 'bert'". Switching chips keeps the stale query ("1 member matches 'bert'"), and there's no visible way to clear it short of leaving the screen.
- **Evidence:** `s-124-members-search.jpg`, `s-125b-members-search-closed.jpg`, `s-126-members-new.jpg`.
- **Cause:** `mobile/app/members.js:135-136` only clears on `onCancelButtonPress`, and the iOS 26 toolbar search close button doesn't fire it.
- **Fix:** Clear the query on `onClose` and on `onBlur` when the text is empty. Or derive the query from the bar's current text on every `onChangeText`, including the empty string the X sends.

**F4. Forms leave the field you're typing in under the keyboard (register, edit profile)**
- **Where:** Register step 1 (Email, Password), Edit profile (Bio). Open display.
- **What:**
  - On register, the focused Email field is half hidden under the Done bar, with its error and hint out of sight (`s-21-register-email-typing.jpg`). Password sits on the keyboard edge and Continue is hidden (`s-23`).
  - In Edit profile, the Bio field and its character count sit under the Done bar (`s-114-edit-bio.jpg`, `s-117`).
- **Cause:**
  - `mobile/app/register.js:181-182` wraps a ScrollView in `KeyboardAvoidingView behavior="padding"`. That shrinks the container but never scrolls to the focused input, and the `InputAccessoryView` Done bar isn't counted.
  - `app/edit-profile.js` has the same problem inside a sheet.
  - Sign-in already does it right with `automaticallyAdjustKeyboardInsets` (`app/sign-in.js:55`).
- **Fix:** Use the sign-in pattern (ScrollView `automaticallyAdjustKeyboardInsets`, no KAV), or `react-native-keyboard-controller`'s `KeyboardAwareScrollView` with `bottomOffset` covering the Done bar. Also set `returnKeyType="next"` and chain the fields, so Return moves on.

**F5. Photo viewer: the counter and credit pill is unreadable on bright photos**
- **Where:** Photo viewer, every photo with a light top (most venue photos).
- **What:** "1 of 17 / @extremecutaway" is white text on a light-grey glass pill, about 1.3:1 on the white ceilings. The pill also jumps from centred to left-aligned and grows when the credit is long ("Henry @man_and_the_earths_satellite").
- **Evidence:** `s-69-viewer.jpg`, `s-73-viewer-thumb-tap.jpg`, `s-77-viewer-doubletap2.jpg`.
- **Fix:** In `mobile/app/photos.js:194-203` (`headerTitle` → `Glass`):
  - Give the pill the navy "prominent" tint the Done button uses, or add a top gradient scrim.
  - Give it a fixed max width with `numberOfLines={1}`, centred.

**F6. Share sends a raw api.pinstripehq.com link, not the photo**
- **Where:** Photo viewer → Share.
- **What:**
  - The share sheet shows "api.pinstripehq.com" with Safari, Reminders and Copy, so a member shares a link to another brand's host instead of the photo.
  - The gallery says "For members only", yet the link opens for anyone. The app itself fetches gallery photos from Pinstripe with no auth (`mobile/src/lib/gallery.js:66`).
- **Evidence:** `s-79-viewer-share.jpg`.
- **Fix:**
  - `mobile/app/photos.js:89-90`: download to cache, as Save already does (`gallery.js:120`), then `Share.share({ url: fileUri })` so the photo itself is shared.
  - Ask the architect whether original URLs should be signed or short-lived.

**F7. Join: iOS offers to save a password for an account that doesn't exist yet**
- **Where:** Register step 1 → Continue.
- **What:** "Save Password?" appears as soon as step 1 leaves the screen (`s-25-register-step2.jpg`). Members who stop at step 3 (it needs a photo) have a saved password for an account that doesn't exist. Jake will then fail to sign in with "his" saved password.
- **Cause:** `textContentType="newPassword"` on a field that unmounts at step 2 (`mobile/app/register.js:223`).
- **Fix:** Keep the password field mounted (hidden) until the final submit, or move the password to the last step.

**F8. "Edit photo and bio" doesn't edit the profile photo; it offers the private reference photo instead**
- **Where:** Profile → Edit photo and bio.
- **What:** The sheet has names, bio, contact details and a **Reference photo** box ("Not added. Add one"), but no profile photo. A member who wants a new public photo will upload the team-only reference photo instead, the opposite of what he meant.
- **Evidence:** `s-120-edit-photo-bio.jpg`, `s-119-edit-profile-lower.jpg`.
- **Fix:**
  - Rename the button "Edit your details" (`mobile/app/(tabs)/profile/index.js:255`), or add the public photo picker as the sheet's first section.
  - Label the reference photo section "Reference photo (only the team sees this)".

**F9. Largest text sizes: two-pane layouts and side-by-side headers break**
- **Where:** Open display at Accessibility XXXL.
- **What:**
  - **Chats:** the names become "C…" and "B", "unbloc / k" breaks mid-word, the pane title "Bertie" is clipped under the header, and the chips are cut off (`s-185-xxxl-chats.jpg`).
  - **What's on:** "Mancheste / r", the night name is cut to "EVENT (IGN…", and "Coming up" sits under the header (`s-180`).
  - **Night page:** "Cover: from a recent night" is drawn over the Count me in button (`s-184`).
  - **Profile:** the name column is about 330pt wide and the bio runs off the edge (`s-186`).
- **Fix:**
  - `mobile/src/lib/duoLayout.js` `canSplit` should also require `fontScale < 1.6` or so, as the layout should follow the content, so accessibility sizes get one column.
  - Profile header and member header: stack vertically when `fontScale` is large.
  - `NightCover.js:116`: put the credit in the flow, under the buttons, when the text is large.

### Medium

**M1. The Duo scroll restore still lands under the large title (round 2 N9 not fixed)**
- **Where:** What's on, after folding (closed) and in landscape.
- **What:** "Coming up" sits behind the "What's on" title band (`s-152-closed-list.jpg`, `s-171-landscape-whatson.jpg`, `s-180`).
- **Fix:** As in round 2: restore with the adjusted content inset, or by item index (`mobile/src/lib/duo.js:106,120`).

**M2. Unfolding flashes the pushed chat full width, then animates a pop**
- **Where:** Chats with a chat open, closed → open.
- **What:** For about 400ms after unfolding, the full-screen chat stretches across 669pt. Then a back-slide animation runs, with a hybrid header (back chevron plus "…" over the Chats title) mid-way.
- **Evidence:** `clips/unfold-detail.jpg` (frames from `posture-inner2.mp4`).
- **Fix:** In `useCollapseIntoSplit` (`mobile/src/lib/duo.js:70-80`), pop without animation (`StackActions.pop` with `animation: 'none'` on that screen while collapsing). Better, render the split immediately and drop the pushed screen underneath it.

**M3. The chat composer doesn't ride the keyboard: it hides behind it, then jumps**
- **Where:** Any chat, opening the keyboard.
- **What:** The keyboard rises over the composer for about 4 frames (around 250ms) before the composer jumps up, and the message list lurches.
- **Evidence:** `clips/kb-open-detail.jpg`.
- **Cause:** `KeyboardAvoidingView` plus a `keyboardWillShow` → `setState` that changes the composer padding (`mobile/src/screens/ChatRoom.js:86-90, 543-546, 617`).
- **Fix:** Use `react-native-keyboard-controller` (`KeyboardStickyView` for the composer, `KeyboardAvoidingView` from the library, or `useKeyboardHandler`). The skill's keyboard recipe drives this from the keyboard's real frame on the UI thread.

**M4. Chat info: the night's icon is cut in half by the header**
- **Where:** Event chat → … → Chat info.
- **Evidence:** `s-58-chat-info.jpg`.
- **Cause:** the ScrollView sits under a transparent header with no inset (`mobile/app/chat-info.js:137`).
- **Fix:** Add `contentInsetAdjustmentBehavior="automatic"`.

**M5. Chat info's "Report this message" doesn't report anything**
- **Where:** Chat info, night chat.
- **What:** The row only opens an alert explaining how to long-press (`mobile/app/chat-info.js:205-207`). It's the wrong word for a room ("message"), and it's a dead end.
- **Fix:** Rename it "Report something in this chat" and open the same submenu the "…" has (pick a recent message), or open `/report?kind=group`.

**M6. After you send or delete, neither the conversation nor the list catches up**
- **Where:** Chats, split view, direct chat.
- **What:**
  - Sending while scrolled up doesn't scroll to your message (`s-91-dm-sent.jpg`, `s-92`).
  - The list row keeps the old preview "E2E after unblock". Its time changes to 12.28am, the time of the message I'd just deleted, so time and text disagree (`s-101-after-group-dismiss.jpg`).
  - After Delete the keyboard pops back up (`s-96-deleted.jpg`).
- **Fix:**
  - Scroll the inverted list to offset 0 on your own send.
  - Have the room list take preview and time from the same last visible message, and update both on send and delete.
  - Don't refocus the composer after a menu action.

**M7. Every Change/Replace on Profile opens the whole Edit profile sheet at the top**
- **Where:** Profile → Private details: Name/Phone/Other way → Change, Reference photo → Replace.
- **What:**
  - Graham taps "Change" by Phone and lands on First name. The phone field is off-screen.
  - "Replace" is shown for a reference photo the sheet then says is "Not added".
- **Evidence:** `s-113-change-name.jpg`, `s-118-replace-ref.jpg`, `s-119`.
- **Fix:** Pass `?focus=phone` (and so on) and scroll to and focus that field. Say "Add" when there's no reference photo.

**M8. The New group sheet has no Cancel or back**
- **Where:** Chats → New message → New group.
- **What:** Every other sheet has Cancel. This one has only a title, so the only exit is dragging down.
- **Evidence:** `s-100-new-group.jpg`.
- **Fix:** Add `SheetCancel` (or a back button, since it came from New message).

**M9. The chat "…" is two different controls**
- **Where:** Chats.
- **What:** In a full-screen chat, "…" is a native pull-down menu (`s-56`, `s-107`). In the split pane, the same "…" opens a centred alert with Cancel (`s-102-dm-more.jpg`). The alert also lacks Chat info.
- **Fix:** Use the same `Stack.Toolbar.Menu` items (`ChatRoom.js:520-533`) in the pane header (`PaneHeader`, `ChatRoom.js:493,506`), for example as a native `@expo/ui` Menu, instead of `showActions`.

**M10. "Message Bertie" from his profile pushes a second copy of the chat you came from**
- **Where:** Chats (split) → … → See profile → Message Bertie.
- **What:** This pushes a full-screen copy of the DM already open in the pane: chat → profile → chat. Back then goes through the profile again.
- **Evidence:** `s-106-message-bertie.jpg`.
- **Fix:** If the DM is the current pane selection or the screen below, go back instead of pushing.

**M11. After a text-size change, chat bubbles keep the old size until you reopen the chat**
- **Where:** Chats, after changing Dynamic Type.
- **What:** The bubbles (and the composer height) stay at XXXL after switching back to Large, while the list beside them updates.
- **Evidence:** `s-190-chat-after-scroll.jpg` vs `s-191-chat-reopened.jpg`.
- **Cause:** `MessageBubble` is `memo` (`src/components/MessageBubble.js:134`) and the FlatList has no `extraData` for the font scale.
- **Fix:** Pass `fontScale` from `useWindowDimensions()` as `extraData` (or in the memo key).

**M12. The photo Report reasons miss the commonest one: "This is me and I'd like it taken down"**
- **Where:** Photo viewer → Report.
- **What:** The guidelines promise "I'll take one down if I'm asked", but the reasons are the generic six (`s-84-report-photo.jpg`).
- **Fix:** For `kind: 'photo'`, add "I'm in this photo and want it removed" as the first reason (`mobile/src/lib/report.js:3`).

**M13. The night page has no scroll-edge treatment**
- **Where:** Night page, scrolled.
- **What:** Scrolled, the Thelorin title slides under the grey back button and the status bar (`s-51-going-scrolled.jpg`). Home and Profile have the top fade, but the night page doesn't.
- **Fix:** Use the same scroll-edge fade as Home, in `src/screens/EventDetail.js`.

### Low

- **L1. Forgot password doesn't carry over what you typed.** From Sign in, the email typed there isn't prefilled. Pass `?identifier=` (`app/sign-in.js:102`); Change password already does. The two screens also name it differently: "Email or Instagram username" vs "Email or Instagram handle". `s-14-forgot.jpg`.
- **L2. Sign in and Join are laid out differently.** Sign-in fields are capped at about 460pt and left-aligned on the 669pt display, while Join's fields run the full width. Pick one width and centre the column. `s-08`, `s-16`.
- **L3. Join copy is uneven.**
  - The validation voice mixes "Please provide your first name" and "Enter a valid email address".
  - "Other way to reach you (optional), for example WhatsApp" sits above a separate "Phone number, Optional", which overlap.
  - The reference-photo dialog repeats the paragraph already on screen.
  - `s-17`, `s-28`, `s-30`.
- **L4. Edit profile Save needs an extra tap.** It shows a "Saved" alert that must be dismissed before the sheet closes. Close and confirm with haptics instead. `s-115`.
- **L5. Turning off "Emails about nights" makes the row jump.** The description shortens, and at the bottom of the scroll the section moves down 18pt under your finger, so the next tap misses the switch. `s-142`, `s-143`.
- **L6. Delete account is oversized.** The sheet is full height with an empty lower 60% (Change password now fits). It has no "Forgotten your password?" link. `s-134`.
- **L7. The info sheets have no visible Close.** Guidelines, privacy and photography notice have only a grabber. Add Done for Graham. `s-06`.
- **L8. The privacy policy has no headings.** In the app, "Who we are" and "What we keep and why" render as body paragraphs. `s-07-privacy.jpg`.
- **L9. Some sheet titles render dim.** "Before you come", "Report this message", "Change password" and "Add photos" render grey while the sheet is at its smaller detent (round 2 noted this for Report; it's on every fitted sheet). The You're going sheet also repeats its title in the big sentence. `s-44`, `s-54`, `s-130`, `s-60`.
- **L10. The "Report a message" submenu entries look identical.** They read "Bertie: 'E2E after unblock'" with no time, so repeated messages can't be told apart. Add the time. `s-57`.
- **L11. Upload credit wording.** "Add 1 photo" is followed by "Add them as Alfie" and "Who took them?"; pluralise properly. The placeholder "e.g. Sam (@samsuits)" uses "e.g." (house copy says "for example") and a suits handle (brand: not tailoring). Edit profile also has "Optional, e.g. …" (`app/edit-profile.js:117`, `app/upload-credit.js:52`).
- **L12. Notifications contradicts itself.** Unread says "Earlier notifications are under Read" while Read says "Nothing yet", and the screen opens on Read. `s-110`, `s-111`.
- **L13. The thumbnail strip doesn't follow taps.** After tapping a thumbnail, the strip doesn't re-centre on the photo shown (6 of 17 is highlighted off-centre). Check `jumpTo` (`app/photos.js` around line 117) against the strip's side padding. `s-73b`, `c-73b.jpg`.
- **L14. Home pull to refresh shows no spinner.** The cover stretches and a band appears, but no spinner. It's probably hidden behind the cover, since `disableAutomaticContentInsets` is set. `clips/home-pull-tile.jpg`.
- **L15. Two different galleries.** The deep-link gallery opens on the root stack (no tab bar) with a shorter cover band than the same gallery opened from What's on. `s-135` vs `s-68`.
- **L16. Landscape tiles cut their text.** On 3-column past-night tiles, "79 photos" becomes "79 phot…". `s-171`.
- **L17. Home's section title is wrong for a far-off night.** "Later this season" heads a night on 1 January 2030, and its subtitle "Every night gets its own cover once it's announced" sits over a strip that has a photo cover. `app/(tabs)/home/index.js:295`. Past nights with photos (2026 Summer, 17 photos) still show the bokeh placeholder on the shelf and in the gallery band, so use the first photo.
- **L18. Two keyboard and colour inconsistencies.**
  - The members search bar brings up a light keyboard while every other field gets the dark one (`s-124`).
  - The members search field is light-grey glass, against navy everywhere else (`s-123`).
- **L19. Red and gold for the same actions.** Destructive actions are gold text on member profiles ("Report Bertie", "Block Bertie") but red in menus. `s-103`.
- **L20. Archived contradicts itself.** The empty Archived chip says "No archived chats yet." then "You'll find their history in Archived." `s-108`.
- **L21. In split view, the first tap only closes the keyboard.** With the chat keyboard up, the first tap in the left pane (for example New message) just dismisses the keyboard. `s-97` vs `s-98`.

### Things that work well now

These round 1 and 2 items are fixed:
- Native context menu on messages (N8).
- Navy header buttons on gallery, chat and sheets (N1 mostly).
- Sheets fit their content (N11) for Before you come and Change password.
- Details stay inside their tab (N10).
- A past night opens in the pane (D10).
- No sender name above every message in DMs.
- Disabled buttons are outlined, not olive.
- "Getting there" is in Inter.
- The cover credit sits at the foot.

The photo viewer gestures are solid: zoom pans instead of closing, drag down to close works over the gallery, and the bars hide without moving the photo. Tab switches don't animate, and stacks and scroll positions survive tab switches and folding.

## 3. Summary

The member app is in good shape for everyday use. The RSVP flow, chats, galleries and the Duo fold/unfold keep their state and mostly look right. The worst problems are dead ends and wrong signals rather than crashes:
- the Join header that disappears after "Keep going" (F1);
- an RSVP error that says "booked" for what is really success (F2);
- a members search you can't clear (F3);
- form fields typed under the keyboard (F4);
- an illegible viewer counter (F5);
- Share handing out a raw Pinstripe link (F6);
- "Edit photo and bio" leading members to upload the private reference photo (F8).

On the Duo, unfolding still shows a pop animation and the scroll restore still sits under the large title (M1, M2). At the largest text sizes the two-pane layouts are unusable (F9). The chat keyboard is the one motion problem, with a visible composer lag (M3).

**Changes made and undone:**
1. Counted member A in on the e2e night with the note "Review test note", then gave the place back. The other session also counted in and out. Final state: `myRsvp: null`, 0 going. The note may remain on the cancelled signup row.
2. Sent one direct message to test member B ("Round 3 review test, please ignore"), then deleted it.
3. Changed member A's bio (added " R3"), then put it back. Verified through `/api/v1/me`.
4. Turned "Emails about nights and club news" off, then on again (`emailNews: true`).
5. Simulator: denied the app's "add to Photos" permission, then reset it with `simctl privacy reset photos-add`.

Nothing was uploaded, reported, blocked or created. No account, group, password or email reset was submitted. The simulator ends signed in as member A, hinge open at 180°, portrait, text size `large`.
