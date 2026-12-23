# Round 2 review: UI/UX designer

Pre-production design review of Manchester Gents on `dev`, 1 December 2026, after the round 1 fixes (`3e90abd..b583fb0`: `d7f4be4` website fixes, `9b6145c` app admin rebuild, `bdbab28` app round 1 fixes, `b583fb0`). Two later commits (`dc4c9ba` architect, `20a6f36` compliance) landed while this review ran. Neither changes the visuals checked here.

Approved design: `documentation/mockups/tonight-and-cover.html`, `all-pages-members.html`, `all-pages-admin.html`, `documentation/REDESIGN-PLAN.md`. Quality bar: the `frontend-design` skill plus the house rules. The app was also judged against `expo-native-ui`, `expo-design-system`, `expo-ui`, `expo-router` and `expo-animation`, and the Duo layouts against `iphone-duo`.

This was a read-only review: no code was changed and nothing was committed or deployed. Prod was not touched. No reports or messages were sent, and no RSVP was made. The report sheet, RSVP sheet and change-password sheet were each opened and then cancelled.

## How it was tested

- **Web:** `scripts/review-shots.mjs` against https://dev.manchestergents.com, at 1280 and 390 wide, as guest, member (Alfie) and admin (Archie). 46 routes, about 90 full-page captures plus their page text. Tall pages were sliced with sharp.
- **App:** dev build `com.manchestergents.app.dev` on the approved iPhone Duo simulator `30FE1C2A-…` (open 669×951pt, closed 678×466pt). Signed in as admin, then signed out to see welcome and sign-in, then signed in as member Alfie, then back to admin.
  - Postures: open 180°, closed, half open 110°.
  - System appearance: light, then dark, then light again.
  - Left as found: hinge open at 180°, light mode, signed in as admin.
- **Static checks** on `mobile/` for the Expo items, with the same greps as round 1.

**Screenshots** are in `/Volumes/claude/claude-501/-Users-leoleung--claude-spares-spare-ANNAy0/1d079569-6a51-460f-a809-20d58fadf0a0/scratchpad/review2/designer/`. Paths below are relative to that folder:
- `app/NN-*.jpg` (full size) and `app/s-NN-*.jpg` (1000px wide)
- `web/<role>/<role>_<route>_<width>.jpg` plus `.txt`
- `web/slices/*.jpg`

**Light vs dark mode doesn't matter.** The app forces dark (`userInterfaceStyle: 'dark'`, `UIUserInterfaceStyle` in Info.plist). The gallery screen looked identical in both system appearances (`app/s-04-past-night-split.jpg` light, `app/s-05-gallery-dark-mode.jpg` dark). The light-grey header glass described in N1 shows up in both, so it isn't caused by the simulator's light mode.

**Caveats**
- Dev data still shapes some screens:
  - The only upcoming night is "E2E test event (ignore)" in 2030, at "Nowhere".
  - Only 3 of the 134 members have a photo.
  - No upcoming night has guests, so "Who's coming" faces and the doubled-faces Low couldn't be checked.
- Several admin pages render inside a nested scroller, so their captures are 900px tall. That is a capture limit, not a bug.

---

## Round 1 status

### Critical and High

| # | Status | Evidence |
|---|---|---|
| C1 Stale photo-preference promise | **Fixed** | Web step 1 now says "I won't share photos or videos of other members without asking them first…" (`web/member/member_events_e2e_test_event_rsvp_1280.jpg`). The app sheet no longer lists the promises (`app/s-18-rsvp-sheet.jpg`). |
| H1 App admin breaks house rules | **Fixed** | Overview: night sentence, "Needs you", "Coming up", "Tools". No stat tiles, no Thelorin group labels, no middle dots (0 left in `mobile/`). Words match the web: Nights, Plan a night, Sharing, On the door, Add a gent, Delete this night (`app/s-11`, `s-12`, `s-14`, `s-15`). A few count strings remain (N12). |
| H2 Members wall of identical placeholders | **Partly fixed** | Letter tiles, photos first, 3 across at 390, handle for some clashes (`web/slices/members1280_p0.jpg`, `members390_p0.jpg`, `app/s-19-members-wall.jpg`). The wall still reads as runs of identical "A"/"D" tiles, handles are sorted out of order, and two "Alex" still clash. See N7. |
| H3 Covers not toned; different covers per surface | **Partly fixed** | Web covers are toned and credited ("Cover: from a recent night"), and members see the same cover on the web and in the app. But app covers are visibly less toned than the web (N2), the app's admin screens still show the placeholder for the same night (N3), and past nights borrow another night's cover (N4). |
| H4 Photo grids leave holes | **Fixed** | Home "From recent nights" has 1 big + 8 small with full rows. Night page "From the night" has full rows (`web/guest/guest__1280.jpg`, `web/slices/autumn1280_p0.jpg`). New crop issue: L5. |
| H5 RSVP words differ | **Fixed** (words) | Web: Count me in → "Before you come", step 1 of 2 → Continue → Count me in. App: Count me in → "Before you come" sheet → Count me in / Not now. Same words, check badges on web. The structure still differs (the web lists all five promises; the app gives a one-line summary), and the sheet has its own problems (N6, N11). |
| H6 Header glass light grey; status-bar collision | **Partly fixed** | The bell is now navy "prominent" glass in every tab and in the folded rail, and Home/Profile have a top scroll-edge fade (`app/s-02-home-scrolled.jpg`). Every other header item is still light-grey glass: back buttons, every sheet's **Cancel** (gold on grey, close to invisible), the gallery's "Select / Add photos", admin "+", and the chat "…". See N1. |

### Medium

| # | Status | Evidence |
|---|---|---|
| M1 Date/time formats | **Fixed** | "Tuesday 1 January 2030, from 7pm" on both, chat "12.57am", admin "7pm". The cover sentences say "from seven" on purpose, as in the mock-up. |
| M2 Chat bubbles show "Mon" | **Fixed** | Clock times inside rooms, only where the sender or time changes (`app/s-06-chats-split.jpg`). |
| M3 Chat IA differs | **Partly fixed** | Both say "Community chat" now. The web still has search, a "1 unread" chip and the sections "The whole club"/"Messages". The app has Active / Unread / Archived chips and "New message". |
| M4 Avatars differ | **Fixed** | Thelorin letter, cream on steel, on both (`app/s-07-profile.jpg`, web wall). |
| M5 Digit countdowns; ", Alfie." on /events | **Fixed** | "Next: the E2E test event (ignore), Tuesday 1 January 2030." and no name on /events. |
| M6 "Who came" without faces | **Fixed** | Faces plus "and 35 more" (`web/slices/autumn1280_p0.jpg`). |
| M7 Admin Nights row actions and filter | **Fixed** | Chips filter, and the actions are "Guest list" (gold) and "Edit" (quiet) on every row. |
| M8 OG cards in fallback fonts | **Fixed** | Thelorin and Inter in both previews (`web/admin/admin_events_e2e_test_event_admin_tab_sharing_1280.jpg`). New copy issue: L3. |
| M9 Six equal pills on the app night screen | **Fixed** | One primary "Add a gent", grouped rows, then Unpublish and Delete at the foot with a note (`app/s-14`, `s-15`). |
| M10 App cover sheet only uploads | **Fixed** | This night / At this venue / Promo plus upload (`app/s-16-admin-cover.jpg`). Its copy is wrong (N3). |
| M11 Phone admin bar names | **Fixed** | Overview / On the door / Chat / More (`web/admin/admin_admin_390.jpg`). |
| M12 Legal sidebar before content on phones | **Fixed** | "Also worth reading" now comes after the notice (`guest_photo_notice_390.txt`). |
| M13 Faint placeholder text | **Fixed** | Web placeholders at 0.66; app `textFaint` 0.62 (about 4.6:1). |
| M14 "MCR Gents" vs Manchester Gents; button labels | **Partly fixed** | The web says "the Manchester Gents app" and uses one label, "Get the app for iPhone". The app's home-screen name is still `MCR Gents` (`mobile/app.config.js:39`), which also shows in iOS Settings and in "Allow location access for MCR Gents" (`ChatRoom.js:256`). This needs Leo's store-name decision. |
| M15 Tailoring copy on guest home | **Fixed** | "…gents who like a good night out as much as you do." A tailoring cue remains elsewhere (L3). |

### Low

| Round 1 Low | Status |
|---|---|
| Admin overview "0 gents are going", early "Send reminders" | Fixed ("No one has said they're coming yet", primary is "Open the guest list"). |
| Member detail possessive; muddy disabled button | Possessive fixed. Disabled primaries in the app are still muddy olive ("Save the cover", "Send report": `app/s-16`, `s-31`). **Partly.** |
| Settings "See who's waiting" when none | Fixed ("See everyone"). |
| Admin night button styles; count formats | Buttons fixed (gold / outline / disabled outline). Counts still come in three formats: "Coming up 1", "Promo (0)" (app cover sheet), "0 of 0 here". **Partly.** |
| Admin photos date wrap and "5 featured" | Fixed ("Saturday 24 October. 5 featured."). |
| Chat reports repetition | Fixed on current data (one "Dealt with" line). |
| "No cover" stripes vs bokeh | Fixed: bokeh everywhere. |
| Profile link styles (web) | Fixed: one underlined-gold `TextLink` style. |
| Dashboard year; "See what's on" twice | Fixed. |
| Register header and preferred name | Fixed. |
| 404 wording | Fixed ("There's nothing at this address."). |
| Straight quotes in photo notice | Fixed (curly throughout). |
| Gallery icon-only refresh | Fixed ("Check for new photos"). |
| Watermark vs shelf labels | **Partly**: the scrim is stronger, but "MANCHESTER GENTS" still sits behind "79 photos" in the app shelf (`app/s-02`). |
| Shelf dates mixing years | **Partly**: the web always shows the year ("7 Nov 2026"); the app shows it only for earlier years ("7 Nov", "25 Oct 2025") (`mobile/src/lib/nights.js:84`). Two rules for one shelf. |
| App selection styling | **Partly**: Events uses a gold left bar on the card; Chats uses a grey fill plus a gold bar (`app/s-03`, `s-06`). |
| App night faces twice | Not re-checked (no guests on the dev night). |
| App "Edit your bio" | Fixed ("Edit photo and bio"). |
| Web chat menu focus | Fixed (gold ring, `ChatApp.module.css:681`). |
| Dev data on public pages | **Still open**: "E2E test event (ignore)" leads the guest home, /events, login, welcome and 404. |

### iPhone Duo (round 1)

| # | Status | Evidence |
|---|---|---|
| D1 Closed night squeezed to 150pt | **Fixed** | Single column at full usable width beside the rail (`app/s-21-closed-whats-on.jpg`, `s-22`). |
| D2 Folding drops the tab rail | **Fixed** for nights and galleries (pushed inside the tab, rail kept). Members, member profile, chat rooms and notifications still push on the root stack (N10). |
| D3 Empty "No night open" pane | **Fixed** | Next night selected in What's on, latest chat in Chats (`app/s-03`, `s-06`). |
| D4 List scroll after closed → half open | **Partly fixed** | Restored, but about 60pt off (one large-title band) (`app/s-20` vs `s-24`). See N9. |
| D5 Glass differs between postures | **Partly fixed** | The bell matches in the rail and on the open display. The back button is dark glass when folded and light grey when open. |
| D6 Even columns around the fold | Fixed / not applicable | Shelves use 2 columns per pane. The wall (4 columns) isn't split. |

### Expo guidelines (round 1)

| # | Status | Evidence (`mobile/`) |
|---|---|---|
| E1 Type tokens | **Partly fixed** | `ThemedText` and the `type` ramp are in (102 `ThemedText` uses, 144 `...type.` spreads). 71 literal `fontSize`s remain (round 1: 225), mostly in admin: `AdminUI.js` 9, `admin/door.js` 8, `ListGroup.js` 6, `admin/photos.js` 6. |
| E2 Spacing, radius, `borderCurve` | **Partly fixed** | `borderCurve` 0 → 48. Literal padding/margin/gap 161 → 101. 23 literal radii (`gallery/[eventId].js:388`, `admin/cover.js:292`, `chat-info.js:236`…). |
| E3 Colours in the theme | **Fixed** | Only `src/lib/bokeh.js` (generated), `admin/tokens.js` and 2 in `admin/photos.js` are outside `theme.js`. |
| E4 `@expo/ui` controls | **Partly fixed** | Admin uses `@expo/ui` `Switch` and date pickers. `src/components/Form.js:1,40` `ToggleRow` still uses RN `Switch` (edit profile, register). |
| E5 Grouped rows and chevron | **Fixed** (minimum) | System chevron (`ListGroup.js:42`). `@expo/ui` `List` not adopted; that's acceptable for these short groups. |
| E6 Custom modals | **Partly fixed** | The uploader prompt is now the `upload-credit` form sheet. `PhotoViewer.js:12` (RN `Modal`) is still used by `AdminMember.js` for the reference photo. |
| E7 Link previews and menus | **Partly fixed** | `PreviewLink` (`Link.Preview` + `Link.Menu`) on night strips, shelf, portraits and chat rows. Message actions are still an `ActionSheetIOS` dialog (N8). |
| E8 Detail routes inside tabs | **Partly fixed** | `event/[id]` and `gallery/[eventId]` are re-exported per tab. `member/[id]`, `members`, `chat/[roomId]` and `notifications` are still root (N10). |
| E9 Scroll edge on Home/Profile | **Fixed** | Top fade present. The credit line sits right under the clock (L13). |
| E10 Haptics only on commits | **Fixed** | `Button.js:4` has none. `PressableScale` takes an opt-in `haptic` prop (`Motion.js:22`). 15 calls in all. |
| E11 Press animation and Reduce Motion | **Fixed** | `.get()/.set()`, 0.97 over 120ms with ease-out `bezier(0.23,1,0.32,1)`, `ReduceMotion.System`. `Placeholder` checks `useReducedMotion()`. `Rise` deleted. |
| E12 Dynamic Type | **Partly fixed** | 12 `maxFontSizeMultiplier` uses (`DISPLAY_MAX_SCALE`). The profile cover still has a fixed `height` (`profile/index.js:227`). Not tested at AX sizes. |
| E13 Idioms | **Mostly fixed** | `Platform.OS` 27 → 1, `useContext` 6 → 0, `selectable` 2 → 8, `tabular-nums` 12. |

---

## New findings, ranked

### High

**N1. Header and sheet buttons still sit on light-grey glass; the sheet Cancel is close to invisible (app, every sheet)**
- **Where:** all seven sheets that use `SheetCancel` (`rsvp`, `report`, `change-password`, `edit-profile`, `delete-account`, `new-message`, `upload-credit`).
- **What:**
  - The sheet **Cancel** is gold text on a light-grey Liquid Glass pill, at about 1.5:1 (`app/s-10-change-password.jpg`, `s-18-rsvp-sheet.jpg`, `s-31b-report-sheet-settled.jpg`).
  - The same grey glass carries white "Select / Add photos" on the gallery (about 2.5:1, `app/s-04`), the gold "+" on admin Nights (`app/s-13`) and the gold "…" in chats (`app/s-29`).
  - Back buttons are grey pills with a dark chevron everywhere on the open display: legible, but off-palette.
- **Why it matters:** round 1 fixed the bell by making it `prominent` with a navy tint. That fix wasn't carried to the rest of the header. The first control a member reaches for in a sheet can't be read.
- **Fix:**
  - `mobile/src/components/SheetCancel.js:16,22`: give both toolbar buttons `variant="prominent" tintColor={colors.headerTint}`, as `NotificationBell.js:71-74` does, or use a plain text button with `hidesSharedBackground` so it draws no glass.
  - `app/gallery/[eventId].js:232`, `app/(tabs)/admin/events.js:37`, `src/screens/ChatRoom.js:461`: move these to `Stack.Toolbar` buttons with the same navy prominent style.
  - Check the back button again once these change. If its glass can't be tinted, keep the dark chevron, which is legible.

**N2. App covers are much less toned than the web's (Home, Profile, night page, welcome, sign-in)**
- **What:** the same club photo is navy-washed on the web (`web/guest/guest__1280.jpg`). In the app it shows a bright white ceiling, a saturated red curtain and white jackets behind the Thelorin sentence (`app/s-01`, `s-07`, `s-17`, `s-26`).
  - `tones.wash` (`color` blend, 0.5) doesn't visibly take effect.
  - The full-width cover has no side scrim: `CoverImage` only adds `coverSide` when `side` is passed, and the full-width covers don't pass it.
  - The flat `rgba(28,40,55,.25)` layer that the web adds (`Cover.module.css:46`) has no app equivalent.
- **Why it matters:** the toned cover is the signature of the redesign, and the app is where members spend their time.
- **Fix:**
  - `mobile/src/theme.js:74-80`: add a flat navy layer at 0.25 (as on the web) to `tones`.
  - `mobile/src/components/night/CoverImage.js:59-60`: draw `coverSide` whenever the words sit on the left of a canvas wider than about 560pt.
  - On a device, check that `mixBlendMode: 'color'` renders. If it doesn't, use `luminosity` plus the navy layer, or desaturate with `expo-image`'s tint.
  - Compare the two surfaces side by side in a unit-free visual check (same photo, web vs app).

### Medium

**N3. Admins in the app see a different cover, and wrong copy about it**
- **What:**
  - For the same night, members (web and app) and the web admin see the club photo ("Cover: from a recent night"). The app's admin overview, Nights list and night card show the bokeh placeholder and "No cover yet." (`app/s-11`, `s-13`, `s-14` vs `s-17`, `web/admin/admin_admin_1280.jpg`).
  - The app cover sheet says "leave it and the home page shows the night-time placeholder", which isn't true (`mobile/app/(tabs)/admin/cover.js:215`). The web says "Until you choose one, it uses the home page photo."
- **Fix:**
  - Return the resolved `cover` on the admin event payloads so `coverOf()` (`CoverImage.js:20`) picks it up in `AdminUI.js:17` and `admin/index.js:96`.
  - Copy the web sentence into `cover.js:215` and into the night row's subtitle (`admin/event/[id].js:192`: "Using the home page photo until you choose one").

**N4. Past nights borrow another night's cover**
- **What:** "2026 Summer Event" shows exactly the same cover as "2026 Spring Event", on the web shelf, the app shelf and the folded list (`web/slices/events1280_p0.jpg`, `app/s-20`, `s-23`). The venue fallback (`lib/covers.js:90-105`, applied at `:216`) is meant for nights still to come, but it runs for past nights too. The tile has no credit, so it looks like a mistake.
- **Fix:**
  - For past nights, skip the venue fallback. Use the night's own first gallery photo (Summer has 17), else the placeholder.
  - Mirror the change in `mobile/src/lib/cover.js` and extend `mobile/test/cover.test.mjs`.

**N5. "Getting there" in gold Thelorin in the app, Inter on the web**
- **What:** the app's night aside titles ("Getting there", "Last time here", "Saying you're coming") use `type.displayS` gold Thelorin (`mobile/src/components/night/Bits.js:132`). The web uses Inter 17/600 cream (`components/night/night.module.css:50`), and the sibling "Who's coming" in the app is Inter (`app/s-03`, `s-17`, `s-22`).
- **Why it matters:** it breaks the Thelorin-only rule (night names, wordmark, big sentences), and it's the only gold section title in the app.
- **Fix:** `panelTitle: { ...type.headline, color: colors.text }`.

**N6. One document, three names, and two links to it on one sheet**
- **What:**
  - "Community terms" on the profile (web and app: `mobile/app/(tabs)/profile/index.js:329`) and in the RSVP sheet ("You've agreed to the community terms… Show them", `mobile/app/rsvp.js:104`).
  - "Community guidelines" in the footer, on welcome, and in the same RSVP sheet ("Read the full community guidelines", `rsvp.js:150`).
  - "event guidelines" in the web RSVP's fifth promise.
  - The promises also say "the social" and "event" where the rest of the site says "night".
- **Fix:**
  - Call it "Community guidelines" everywhere.
  - In the sheet, keep one link: "You've agreed to the community guidelines. Read them again."
  - Reword promise 5 to "I've read the community guidelines and I'll follow them."

**N7. The members wall still reads as a wall of blanks, and its order looks broken**
- **What:**
  - With 131 of 134 members photo-less, the wall is runs of six to twenty identical "A", "D"… tiles (`web/slices/members1280_p0.jpg`, `app/s-19`).
  - `sortWall` sorts by the hidden real name, while tiles show the handle, so "@dapperdave78" and "@nicesuits99" sit among the A's and "@charliecub" among the C's (`lib/memberWall.js:63`).
  - Two "Alex" tiles still clash.
  - At 390, "@alexandertheg reat" breaks in the middle of the handle (`web/slices/members390_p0.jpg`).
- **Fix:**
  - Sort by the shown name: `byName(a.wallName || a.name, …)`.
  - Use two-letter initials.
  - Give photo-less members smaller tiles in a compact grid after the faces, so the faces lead.
  - Run `wallNames()` clash detection on the final shown names.
  - Keep names on one line with `text-overflow: ellipsis`.

**N8. Message actions are a centred dialog, not a context menu**
- **What:** long-pressing a bubble opens `ActionSheetIOS`, which on the unfolded Duo is a centred alert (`app/s-30-message-menu.jpg`, `src/lib/actionSheet.js:7`). The bubble isn't lifted, and there's no preview.
- **Fix:** wrap the bubble in a native context menu (`@expo/ui/swift-ui` `ContextMenu` with the bubble as preview) with the same actions. Keep `showActions` for Android.

**N9. Duo scroll restore lands about 60pt off**
- **What:** after closed → half open, the What's on list came back about 60pt higher than before the fold (`app/s-20` vs `s-24`). `useKeptScroll` adds `useHeaderHeight()` (`mobile/src/lib/duo.js:106,120`), which doesn't include the large-title band shown on the closed display (`events/_layout.js:8`).
- **Fix:** save `contentOffset.y + contentInset.top` from the scroll event's `adjustedContentInset`, or restore by first visible item (`onViewableItemsChanged` + `scrollToIndex`), which doesn't depend on header height.

**N10. Some detail screens still drop the tab bar and rail**
- **What:** the members wall, a member's profile, a chat room opened from Home, and notifications push on the root stack. The tab bar disappears on the open display, and so does the rail when folded (`app/s-19`, `s-29`).
- **Fix:** re-export `member/[id]`, `members`, `chat/[roomId]` and `notifications` inside each tab's stack, as was done for `event` and `gallery`.

**N11. Sheets: double dismiss and empty height**
- **What:**
  - "Before you come" has both Cancel and "Not now" (`rsvp.js:153`).
  - It opens at full height with an empty lower half, as does Change password (three fields) (`app/s-18`, `s-10`).
  - The admin cover sheet has no Cancel at all, unlike the others.
- **Fix:**
  - Drop "Not now" (Cancel does the job).
  - Use `sheetAllowedDetents: 'fitToContents'` for RSVP, Change password and Report.
  - Add `SheetCancel` to `admin/cover.js`.

### Low

1. **"RSVP" and "book" reach members.**
   - Guest and member home: "…into the app, along with RSVPs, messages and photos" (`app/page.js:272`).
   - /delete-account: "RSVPs".
   - Privacy: "nights you've booked", "any note you add to an RSVP".
   - App admin setting footer: "before they can RSVP" (`admin/settings.js:45`).
   - Use "your place at nights", "said you're coming" and "the note you leave when you say you're coming".
2. **Shelf date rule differs between surfaces.** Pick one rule ("7 Nov" this year, "25 Oct 2025" earlier, as in the app) and use it in both `mobile/src/lib/nights.js:84` and the web shelf.
3. **The club share card says "Relaxed socials for suited gents"** (`app/layout.js:64,68,86` and the Settings share text), a tailoring cue. The card also shows the wordmark twice. Use "Relaxed nights out at The Lodge: drinks, good company and a bit of style." The photos-card note says "Its background is the night's cover", but the preview is plain navy while the night's resolved cover is a photo (N3).
4. **Count strings:** "0 going" as a group title, "0 of 0 here", and "E2E test event (ignore): 0 going" (app admin and Home "For the team"). Use "No one's going yet", "Nobody to tick off yet" and "Nobody going yet".
5. **Gallery tiles crop off heads.** The third row of "From the night" shows torsos (`web/slices/autumn1280_p0.jpg`). Use `object-position: 50% 30%` for portrait images in `components/ui/GalleryGrid.module.css:34` and `PhotoTiles.module.css:26`.
6. **Disabled primary buttons in the app are muddy olive.** Use the normal gold at 40% opacity (`mobile/src/components/Button.js`).
7. **The admin overview sentence repeats the date** ("…Tuesday 1 January 2030." then "Tuesday 1 January 2030 at Nowhere."). Start the sub-line with the venue.
8. **Web chat opens with an empty right pane** ("Pick a chat on the left…"). Select the latest chat as the app does.
9. **The admin tab has no bell**, though every other tab has one "in the same place" (`NotificationBell.js` comment). Add `NotificationToolbar` to `admin/index.js`.
10. **Link styles differ in the app.** Admin "Needs you" links are underlined gold; everywhere else they're plain gold. Pick one (plain gold, as in the rest of the app).
11. **Same state, different copy.** Profile says "Nothing planned yet." while naming a planned night; the web dashboard says "No nights on your list yet." Use the web wording.
12. **Web RSVP panel open with the cover's "Count me in" still visible.** Hide the cover button while `#rsvp` is open.
13. **The cover credit sits under the status bar** next to the clock on Home, Profile and night pages (`app/s-01`). Move it to the bottom right of the cover.
14. **Smaller app details:**
    - A 1:1 DM shows the sender's name above every incoming run (`app/s-29`). Hide it in DMs.
    - The report sheet's title renders dim (`app/s-31b`).
    - Welcome buttons are capped at about 460pt while sign-in fields span 656pt on the open display (`app/s-26`, `s-27`).
    - The `<details>` "▶ All 40 on the guest list" uses the browser's default marker on the past-night page.
    - The report intro promises "The team reads every report within 24 hours". Make sure that's a promise the team can keep (compliance).

---

## iPhone Duo

Verified on the Duo simulator (iOS 27.2 runtime, dev build). Configurations:
- open 180° (669×951pt)
- closed: outer display 678×466pt with the 84pt side rail
- half open 110° (portrait, iOS splits the lit screen across the fold)

Flows checked across the transitions: What's on with a night selected → fold → back to the list → half open; Chats split with a default selection; admin screens on the open display.

**Working well**
- Default selection in both split screens. No empty pane.
- Folding pushes the selected night inside the What's on tab, so the rail stays (D2).
- On the closed display the night page is one column at full usable width (D1).
- The selected night survives open → closed → half open.
- The bell sits in the rail above the tabs when folded and in the header when open, with the same navy glass in both (D5, bell only).
- The tab bar minimises on scroll in both orientations.

| # | Finding | Fix | Shot |
|---|---|---|---|
| D7 | Scroll restore is about 60pt off after closed → half open (N9). | Use the adjusted content inset, or restore by item index (`src/lib/duo.js:106`). | `app/s-20`, `s-24` |
| D8 | The members wall, member profile, DMs and notifications drop the rail when folded and the tab bar when open (N10). | Tab-scoped routes. | `app/s-19`, `s-29` |
| D9 | On the open display, header items other than the bell render light-grey glass. In the folded rail the same back button is dark (N1). | Navy prominent toolbar items everywhere. | `app/s-13` vs `s-21` |
| D10 | Past-night tiles open the photos full screen even while the list is split, so the selected night leaves the pane. That's fine for photos, but there's no way to see a past night's page beside the list. | When split, show a past night's page in the pane, with "See all N photos" opening the gallery. | `app/s-04` |

**Not verified:** inner landscape, Split View slots, Dynamic Type at AX sizes, VoiceOver, keyboard and draft behaviour across postures (the hardware keyboard was attached), and the camera region.

---

## Expo guidelines

New deviations (round 1 E-items are in the status table above):

| # | Guideline | Where (`mobile/`) | Deviation | Fix |
|---|---|---|---|---|
| E14 | Native toolbar items, one style (`expo-router` toolbar, `expo-native-ui` glass) | `SheetCancel.js:16,22`, `gallery/[eventId].js:232`, `admin/events.js:37`, `ChatRoom.js:461` | Mixed `headerRight` Pressables and toolbar buttons on default glass that goes light over navy (N1). | `Stack.Toolbar.Button variant="prominent" tintColor={colors.headerTint}` for every header action. |
| E15 | Context menus, not custom dialogs (`expo-router`/`expo-ui`) | `src/lib/actionSheet.js:7`, `ChatRoom` long-press | Message actions in an `ActionSheetIOS` alert (N8). | `@expo/ui/swift-ui` `ContextMenu` with the bubble as preview. |
| E16 | Form sheets sized to content (`expo-router` form-sheet) | `_layout.js:76,78,80` | RSVP, Change password and Report open tall with empty space (N11). | `sheetAllowedDetents: 'fitToContents'`. |
| E17 | Tokens over literals (`expo-design-system`) | `AdminUI.js`, `admin/door.js`, `ListGroup.js:62-65`, `admin/photos.js` | The admin rebuild reintroduced literal font sizes (71) and radii (23). | Move them to `type.*` / `radius.*`. `ListGroup` title → `type.headline`, sub → `type.subhead`, footer → `type.footnote`. |
| E18 | Thelorin as a display token only | `night/Bits.js:132` | `type.displayS` used for a section label (N5). | `type.headline`. Keep display steps for night names and sentences. |
| E19 | Reanimated loop and Reduce Motion | `Motion.js:56` | Fine. Kept as a positive: `withRepeat` only runs when Reduce Motion is off. | None. |

**Animation and haptics review (`expo-animation`).**
- **Press feedback:** a 0.97 scale over 120ms, strong ease-out, on the UI thread, with Reduce Motion respected. It passes the gate: tens of times a day, purpose is feedback.
- **Haptics:** opt-in, fired on RSVP success, door ticks and sends. Correct.
- **Tabs and screen transitions:** platform defaults, with no tab sliding.
- **Nothing over-animated was found.**
- **Not feel-checked:** the release build on hardware. The simulator isn't a performance environment.

---

## Summary

Round 1 landed well. The critical consent text is gone, the app admin now follows the website's night-centred design and the house rules, and the RSVP words are one flow ("Count me in", "Before you come"). Photo grids have no holes, dates and times match, the main Duo problems are fixed (D1–D3), and most Expo items are done (haptics, motion, colours, previews).

What still needs work:
1. **The header glass fix only reached the bell.** Every sheet's Cancel is gold on light-grey glass and nearly unreadable, as are "Select / Add photos", admin "+" and chat "…" (N1, High).
2. **App covers are visibly less toned than the web**, so the brand's signature cover looks raw in the app (N2, High).
3. **Cover consistency has three gaps:** app admin screens show a placeholder where members see a photo, with wrong copy (N3); past nights borrow another night's cover (N4); and "Getting there" is gold Thelorin in the app only (N5).
4. **Wording and layout:** the community guidelines go by three names (N6). The members wall still reads as rows of identical letters and is visibly out of order (N7).
5. **Smaller platform items:** message actions use a dialog, not a context menu (N8); the Duo scroll restore is about 60pt off (N9); four detail routes still drop the tab bar or rail (N10); and the sheets are oversized (N11).
