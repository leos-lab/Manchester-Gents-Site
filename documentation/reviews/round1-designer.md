# Round 1 review: UI/UX designer

Pre-production design review of Manchester Gents on `dev` (commit `f5bd55a`), 1 December 2026.
Approved design: `documentation/mockups/tonight-and-cover.html`, `all-pages-members.html`, `all-pages-admin.html`.
Quality bar: the `frontend-design` skill plus the house rules (UK English, sentence case, no all-caps labels, no eyebrow labels, no "A · B" strings, no "→", no single-word colour accents, no stat tiles, not tailoring-themed). The app was also judged against Expo's `expo-native-ui`, `expo-design-system`, `expo-ui`, `expo-router` and `expo-animation` skills, and the Duo layouts against the `iphone-duo` skill.

Read-only review: no code was changed and nothing was deployed. Prod was not touched.

## How it was tested

- **Desktop and mobile web:** `scripts/review-shots.mjs` against https://dev.manchestergents.com at 1280 and 390 wide, as guest, member (Alfie) and admin (Archie). 49 routes, about 100 screenshots plus page text. The mock-ups were rendered at 1440 and compared side by side.
- **iOS app:** dev build `com.manchestergents.app.dev` on the iPhone Duo simulator (30FE1C2A…, iOS 27.2 runtime, Xcode 27.2 build 27B52), signed in as the e2e admin. Postures: open 180°, closed (outer display), half open 110°. The hinge was put back to open 180° at the end.

**Screenshots** are in `/Volumes/claude/claude-501/-Users-leoleung--claude-spares-spare-ANNAy0/1d079569-6a51-460f-a809-20d58fadf0a0/scratchpad/review/designer/`. Paths below are relative to that folder: `web/<role>/<role>_<route>_<width>.jpg`, `app/NN-*.jpg` and `mock/*.jpg`. Tall pages were also cut into `_pN.jpg` slices.

**Caveats**

- Dev data shapes some screens. The only upcoming night is "E2E test event (ignore)" on 1 Jan 2030, and the latest past night is "Dev test", with a pumpkin cover. So "1127 days until…" and the pumpkin covers on the login and legal pages are dev artefacts. Each finding below says whether the problem would survive real data.
- The Mac's load average was 140–470 during the app session, so simulator input lagged by several seconds. Taps that seemed to be ignored were really queued. They are **not** reported as app bugs.
- In the full-page web captures, the admin sidebar appears to stop at 900px, and the phone bottom bar sits over the content. Both are `position: sticky`/`fixed` in a full-page capture, not real bugs (checked in `components/admin/AdminShell.module.css`).

---

## Top issues (summary)

1. **A false consent promise.** Every RSVP, on web and in the app, still says *"All guests will have stated their photo preferences in this form"*, but photo preferences were removed. (Critical)
2. **The app's Admin tab ignores the approved design and the house rules.** It has stat tiles, ALL-CAPS gold Thelorin group labels ("UPCOMING EVENTS", "WORKSPACES"), "@handle · joined…" strings, and "Events" where the website says "Nights". (High)
3. **The members wall is 134 identical blurred placeholders.** Most members have no avatar, there is a member called "…", and five people are just "Alex"/"Andrew". The page reads as empty, and this will look the same on prod. (High)
4. **Cover photos are not toned navy and gold** as the design specifies. The big Thelorin sentence sits on raw, bright photos (white dinner jackets), so legibility and brand both suffer. Covers also differ between pages (photo on `/`, placeholder on `/events`) and between the web and the app. (High)
5. **The photo grids have holes** on the guest home page ("From recent nights") and on a past night's page ("From the night"). This is the first thing a prospective member sees. (High)
6. **RSVP wording and flow differ between surfaces.** The web has three steps ("Before you book" → "Book your place"). The app has one ("Before you RSVP" → "Confirm my spot"). The design says "Count me in". (High)
7. **App header controls are a light-grey glass pill with gold icons** (bell, compose, back) on the unfolded display: about 1.6:1 contrast and off-palette. The home cover also scrolls under the status bar and bell with no scroll-edge effect. (High)
8. **Duo outer display:** the night page decides "wide" from the window width, which includes the 84pt rail, so the text column is squeezed to about 150pt. A night pushed during a fold also drops the tab rail. (High/Medium)

---

## Critical

### C1. Stale photo-preference promise in the RSVP consent (web and app)
- **Where:** web night page RSVP panel, step 1 (`/events/e2e-test-event`, member). App "Before you RSVP" sheet.
- **What:** "Respect for privacy … *All guests will have stated their photo preferences in this form.*" Photo consent is deprecated (REDESIGN-PLAN: "the photography notice replaces it"), so the form asks for no preferences.
- **Why it matters:** members agree to a statement that is false, on a consent screen. That is a trust and legal problem.
- **Fix:** rewrite the item in `lib/consentContent.js:24`. Check whether the live text comes from the DB (the panel shows "Last updated 30 November 2026"). If it does, update that row as well, and bump the version so members agree to the new wording. Suggested text: "I won't share photos or videos of other members without asking them first. Photos by our photographers are covered by the photography notice."
- **Shots:** `web/member/member_events_e2e_test_event_1280.jpg`, `app/05-rsvp-sheet.jpg`

---

## High

### H1. App Admin tab breaks the house rules and doesn't match the website admin (app)
- **Where:** Admin tab overview, the night screen, and every admin list.
- **What:**
  - Stat tiles: "1 Reports to review / 3 New members (2 weeks) / 134 Members".
  - Group titles in gold Thelorin, so they render in ALL CAPS: "UPCOMING EVENTS", "NEW MEMBERS", "WORKSPACES", "GOING · 1".
  - 22 middle-dot meta strings ("@mg_e2e_admin · joined November 2026", "Tuesday, 1 January 2030 · 19:00").
  - Engineering words: "Workspaces", "Event assets", "Create event".
  - An unlabelled "1" on the upcoming-night row.
- **The website admin** was rebuilt around the night: an overview with "Needs you" and "Coming up", Nights, On the door, Messages, Settings. The app still uses the old card grid that the admin mock-up says "Overview replaces".
- **Why it matters:** these are banned patterns. An admin moving between the website and the phone meets two vocabularies (Events vs Nights, Event assets vs Sharing, Add guests vs Add a gent, Delete event vs night).
- **Fix:**
  - `mobile/src/components/ListGroup.js:54`: group `title` in Inter 17/600 cream, sentence case, no Thelorin.
  - Delete `StatTile` (`ListGroup.js:43`). Rebuild `mobile/app/(tabs)/admin/index.js` as the web overview: the night sentence, then "Needs you" (reports, missing cover, new members without a reference photo), then "Coming up".
  - Replace every " · " join with sentences or line breaks. The list is in Appendix A.
  - Rename to match the web: Events → Nights, Create event → Plan a night, Event assets → Sharing, Door list → On the door, Delete event → Delete this night.
  - Show "1 going", not a bare "1".
- **Shots:** `app/09-admin-overview-stat-tiles.jpg`, `app/10-admin-night.jpg`, `mock/guest_all_pages_admin_html_1440_p0.jpg`

### H2. Members wall: a page of identical placeholders (web, and the app wall too)
- **Where:** `/members` (member), 1280 and 390.
- **What:**
  - All 134 portraits are the same blurred bokeh placeholder, because most members have no `avatarUrl`. That is true of the real member table, so prod will look the same.
  - The first member is named "…".
  - Five "Alex"/"Andrew" tiles can't be told apart.
  - At 390 the 2-column wall of tall portraits is 9,169px long.
- **Why it matters:** the design leads with "84 members. You've met 23 of them." and a wall of faces. A wall of blanks reads as broken, or as an empty club.
- **Fix:**
  - When there is no avatar, put the member's initials (cream on steel) or their first letter in Thelorin on the placeholder, so each tile is distinct.
  - Sort members with photos first within each filter.
  - Use 3 columns below 480px.
  - Fall back to the Instagram handle when names collide or are punctuation (`lib/memberWall.js` / `toPublicMember`).
  - Fix the "…" record.
- **Shots:** `web/member/member_members_1280_p0.jpg`, `web/member/member_members_390_p0.jpg`

### H3. Covers aren't toned, and the same night gets different covers (web and app)
- **What:**
  - Home (`/`) and the past-night hero use the raw photo with only a bottom gradient. The design specifies covers "toned navy and gold". "(IGNORE), ALFIE." sits on white dinner jackets, and the nav links sit on bright lamps.
  - The same upcoming night shows a photo cover on `/` but the bokeh placeholder on `/events` and in the app.
  - "2026 Summer Event" has a photo tile on the web shelf but a placeholder in the app shelf.
  - There is no "Cover: …, photo by …" credit, which the design shows.
- **Why it matters:** this is the signature visual of the redesign. Untreated photos look off-brand, and the sentence fails contrast over light areas.
- **Fix:**
  - In `components/night/Cover.module.css` (`.picture::after`, line 32), add a navy multiply/duotone layer, for example `background: linear-gradient(90deg, rgba(20,29,41,.85) 0%, rgba(20,29,41,.35) 60%), rgba(28,40,55,.35)` plus `filter: saturate(.75)` on the image. Mirror it in `mobile/src/components/night/CoverImage.js`.
  - Resolve every surface's cover through one function, `lib/covers.js`, and the app's copy `mobile/src/lib/cover.js`. Add a unit test that the same event gives the same cover in both.
  - Render the credit line.
- **Shots:** `web/member/member__1280.jpg`, `web/member/member_events_1280.jpg`, `app/03-events-split-empty-detail.jpg`

### H4. Photo grids leave holes (web)
- **Where:** guest home "From recent nights" (1280), and a past night's "From the night" (`/events/2026autumn`).
- **What:** `components/ui/GalleryGrid.module.css` is a 6-column, 120px-row grid with `.big` tiles spanning 2×2. With 9 photos (home) or 6 (night page, which sits in a narrower column), it leaves empty cells: a lone tile bottom-left and blank right columns.
- **Why it matters:** the guest home page is the club's shop window, and holes read as broken.
- **Fix:** pick the tile count to fill the grid: 6 columns × 3 rows = 18 cells, so 2 big + 10 small, or 1 big + 14 small. Alternatively drop `.big` when the count doesn't fit, or use a fixed template (`grid-template-areas`). On the night page, use 4 columns in the narrow column.
- **Shots:** `web/guest/guest__1280.jpg`, `web/member/member_events_2026autumn_1280.jpg`

### H5. RSVP flow and words differ across surfaces (web and app)
- **What:**
  - Web: hero "Count me in" → inline panel "Count me in, Step 1 of 3: Before you book" → … → "Book your place" (`components/EventSignupButton.js:18`).
  - App: "Count me in" → sheet "Before you RSVP" → "Confirm my spot" / "Not now" (`mobile/app/rsvp.js:69,93`, `mobile/app/_layout.js:74`).
  - Web step 1 has five large gold dots with "Agreed" tags. They look like radio buttons but aren't interactive. The app uses check badges, which are clearer.
  - On the web the panel is already expanded under the hero, so "Count me in" appears twice on one screen.
- **Why it matters:** the club's main action needs one name all the way through ("Count me in" → "You're going"). The design has no "book", and nobody pays.
- **Fix:**
  - One vocabulary: button "Count me in", step title "Before you come", final button "Count me in", confirmation "You're going".
  - Use the app's check-badge list on the web.
  - Collapse the web panel until "Count me in" is pressed, or drop the hero button when the panel is visible.
- **Shots:** `web/member/member_events_e2e_test_event_1280.jpg`, `app/05-rsvp-sheet.jpg`

### H6. App header glass is light grey, and content collides with the status bar (app, unfolded)
- **What:**
  - On the inner display the native header items (bell, compose, back) sit in a light-grey Liquid Glass pill. Gold on that grey is about 1.6:1, and grey isn't in the palette. In the folded rail the same glass renders dark.
  - On Home and Profile (`disableAutomaticContentInsets`) the cover scrolls under the status bar and the bell with no scroll-edge effect. When scrolled, "Count me in" sits under the clock.
- **Fix:**
  - Tint the header item group navy, or set an explicit glass tint (`tintColor: colors.navy` / `glassEffectStyle`) in `mobile/src/components/NotificationBell.js`.
  - Check against `userInterfaceStyle: 'dark'`.
  - On Home and Profile, enable the system scroll-edge effect or add a top navy gradient once the scroll offset is past 0 (`app/(tabs)/home/index.js`, `profile/index.js`).
- **Shots:** `app/01-home-admin-open.jpg`, `app/02-home-admin-scrolled-statusbar-overlap.jpg`, `app/06-chats-list-glass-toolbar.jpg`

---

## Medium

| # | Surface / page | What's wrong | Why it matters | Fix | Shot |
|---|---|---|---|---|---|
| M1 | Web + app, everywhere | Date and time formats differ: "Tuesday 1 January 2030, from 7pm" (web) vs "Tuesday, 1 January 2030 · 19:00" (app admin) vs "8.52pm" (chat reports) vs "Mon" (chat). | Inconsistent, and the 24-hour clock isn't the club's voice. | One formatter shared by `lib/tonight.js` and `mobile/src/lib/format.js`: weekday without a comma, "7pm"/"7.30pm". | `app/10-admin-night.jpg`, `web/admin/admin_admin_chat_reports_1280.jpg` |
| M2 | App chat room | Every bubble shows "Mon" under it, even though day dividers already exist (`MessageBubble.js:67` uses `messageTime`, which returns a weekday for older messages). | Noise, and the actual time is missing. | Inside a room use `clockTime()`. Keep `messageTime` for the chat list. Show one time per sender group. | `app/07-chat-room-split.jpg` |
| M3 | Web vs app chat | Web: "Community chat", sections "The whole club"/"Messages", search plus an "1 unread" chip, logo icon. App: "Community", Active/Unread/Archived chips, people icon. | The same feature has two information architectures. | Agree one: "Community chat"; chips Active, Unread, Archived on both; the same icon. | `web/member/member_chat_1280.jpg`, `app/06-chats-list-glass-toolbar.jpg` |
| M4 | App | Avatars without a photo show gold initials ("AE"). The web shows a bokeh placeholder. | The same person looks different on each surface. | Pick one (initials work better; see H2) and use it in `components/ui/Avatar.js` and `mobile/src/components/Avatar.js`. | `app/08-profile-tab.jpg` |
| M5 | Web home and `/events` | The sentence uses digits for long countdowns ("1127 days until…"), and `/events` appends ", Alfie." (the mock-up only does that on Your evenings). | With real data, a night announced months ahead reads "Ninety-four days until…" or "94 days…", neither of which matches the mock-up's tone. | In `lib/tonight.js` (and the mobile copy), beyond about 30 days say "Next: the January Social, Thursday 16 January." Drop the name on `/events`. | `web/member/member_events_1280.jpg` |
| M6 | Web night page, past | The hero shows a faces stack ("40 came"), but the "Who came" section just says "40 gents were on the guest list." with no faces (the mock-up shows faces). | Wasted section, and it doesn't match the design. | Render `Faces` there. | `web/member/member_events_2026autumn_1280.jpg` |
| M7 | Web admin Nights | Row actions change colour per row: "Guest list" is gold on the upcoming row and white on past rows; "Photos" is gold. With the "Coming up" chip selected, "Past nights 3" still shows, and only 3 of 12 past nights are listed. | Unclear hierarchy, and the filter doesn't filter. | Give the primary action one fixed style (`TextLink tone="gold"`) and make the rest `quiet`. Make the chips actually filter. | `web/admin/admin_admin_events_1280.jpg` |
| M8 | Web admin Sharing | The OG share-card previews render in a fallback serif/sans, not Inter or Thelorin. | The shared card is the club's face on WhatsApp and Instagram. | Load the Inter and Thelorin font data in the `opengraph-image` routes (`ImageResponse` `fonts:`). | `web/admin/admin_events_e2e_test_event_admin_tab_sharing_1280.jpg` |
| M9 | App admin, night | Six equal pill buttons: "Unpublish" carries the same weight as "Edit details"; "Cover photo" and "Event assets" overlap; "Door list" and the "On the door" tab are duplicated on the web. The title appears twice (nav title and Thelorin title). | Weak hierarchy, and a risky action placed at eye level. | One primary action (Add a gent), a grouped list for the rest, and "Unpublish" moved down beside "Delete this night". Hide the nav title until scrolled. | `app/10-admin-night.jpg` |
| M10 | App admin, cover | The "Cover photo" sheet only offers "Upload a new photo". The web has a picker (This night / At this venue / Promo, with wide and tall focus). | Parity: admins expect the same tool on both. | Port `CoverPicker`'s three sources to `mobile/app/(tabs)/admin/cover.js`. | `app/11-admin-cover-sheet.jpg` |
| M11 | Web mobile admin | The bottom bar says "Tonight / Door / Chat / More", but the sidebar says "Overview / On the door / Chat reports". "Tonight" is shown when the night is years away. | Two names for one place. | Use the sidebar names, or "Overview" until the night's own day. | `web/admin/admin_admin_390.jpg` |
| M12 | Web legal pages, mobile | On `/photo-notice` and `/privacy` at 390, the "Also worth reading" sidebar renders **before** the content. | Readers have to scroll past navigation to reach the notice. | Order the aside after the main content below the breakpoint (CSS `order` or DOM order). | `web/guest/guest_photo_notice_390.jpg` |
| M13 | Web | Placeholder text is cream at 40–45% opacity (about 3.3:1). The app's `textFaint` (42%) is used for 11pt chat timestamps (about 3.6:1). | Fails WCAG AA for small text. | Raise both to at least 60% (about 4.6:1). | `web/guest/guest_login_1280.jpg`, `app/07-chat-room-split.jpg` |
| M14 | Get the app | The app is called "MCR Gents", but the club is "Manchester Gents" everywhere else. Buttons say "Get it for iPhone" here and "Get the app for iPhone" on home. | Brand naming, and different labels for the same action. | Decide the store name; until then say "the Manchester Gents app". Use one button label. | `web/guest/guest_get_the_app_1280.jpg` |
| M15 | Web home, guest | The copy is tailoring-themed: "gents who care about good tailoring as much as you do", "Dress sharp". | Breaks the house rule. | "…and talk with gents who like a good night out as much as you do." | `web/guest/guest__1280.jpg` |

## Low

- **Admin overview (web):** "0 gents are going." should be "No one has said they're coming yet." "Send reminders" is the primary action three years before the night; show it only in the final week. `web/admin/admin_admin_1280.jpg`
- **Admin member detail (web):** "Members can see Bertie first name" is missing the possessive ("Bertie's"). The disabled "Save changes" is a muddy olive; use 40% opacity of the normal button instead. `web/admin/admin_admin_members_mg_e2e_bertie_1280.jpg`
- **Admin settings (web, 390):** "See who's waiting" sits next to "Nobody is waiting". Say "See everyone" when the count is 0. `web/admin/admin_admin_settings_390.jpg`
- **Admin night (web):** the button row mixes three styles ("Export the list" ghost, which looks disabled; "Add a gent" gold; "Add several from a list" underlined text). Counts are written "(0)" here, "Coming up 1" elsewhere and "Archived 12" in the app; pick one format. `web/admin/admin_events_e2e_test_event_admin_1280.jpg`
- **Admin photos (web):** the night list column is about 230px, so dates wrap ("Saturday 7 / November"), and one row says "5 featured" instead of a date. `web/admin/admin_admin_photos_1280.jpg`
- **Chat reports (web):** "Dealt with" repeats an identical line ten-plus times with no grouping or "show more". `web/admin/admin_admin_chat_reports_1280.jpg`
- **Admin "No cover" thumbnails** use diagonal stripes, but the member side uses the bokeh placeholder. Use the same placeholder. `web/admin/admin_admin_events_1280.jpg`
- **Profile (web):** link styles are mixed. "Change"/"Add" are underlined gold, "Read it again" and "See your profile as others do" are plain gold, "Delete your account" is underlined red. Use one `TextLink` tone per role. `web/member/member_profile_1280.jpg`
- **Dashboard (web):** "is on Tuesday 1 January" leaves out the year when the night is in another year. "See what's on" appears twice. `web/member/member_dashboard_1280.jpg`
- **Register (390):** the header still shows "Join the club" on the join page. "Preferred name (optional)" is always visible even when "Yes, show it" is chosen; show it only for "No, use another name". `web/guest/guest_register_390.jpg`
- **404:** "There's no night at this address." appears for any unknown URL, not just night URLs. Use "There's nothing at this address." for non-`/events/*` paths. `web/guest/guest_this_page_does_not_exist_1280.jpg`
- **Photo notice body:** straight quotes ("you'd", "we'll") and a spaced em dash, while the UI uses curly quotes. Normalise the CMS text. `web/guest/guest_photo_notice_390.jpg`
- **Gallery (web):** the icon-only refresh button next to "Add your photos" has an unclear purpose. Give it a visible label or tooltip and check its `aria-label`. `web/member/member_events_2026autumn_photos_1280_p0.jpg`
- **Watermarked covers:** the "MANCHESTER GENTS" watermark baked into photos collides with the date and "79 photos" labels on shelf tiles. Add a stronger bottom scrim to `CoverShelf` tiles. `web/member/member_events_1280.jpg`
- **Shelf dates:** "24 Jan" sits next to "25 Oct 2025". Always show the year for nights in a previous calendar year, or never show it.
- **App selection styling:** Events marks the selected item with a gold outline, Chats with a grey fill and a gold bar. Use one treatment. `app/04-event-detail-split.jpg`, `app/07-chat-room-split.jpg`
- **App night detail:** the guest faces appear twice (hero stack plus "Who's coming") when only a few are going. `app/04-event-detail-split.jpg`
- **App profile:** "Edit your bio" here vs "Edit photo and bio" on the web. `app/08-profile-tab.jpg`
- **Web chat:** the menu's focus-visible state is only a 7% background change (`components/chat/ChatApp.module.css:679`). Add the gold focus ring used elsewhere.
- **Dev data on public pages:** test nights ("Dev test", "E2E test event (ignore)") feed the home sentence, the login/guidelines covers and 404 suggestions. Add a "hidden from the public" flag for test nights so UAT looks like prod.

---

## Copy and terminology: web vs app

| Concept | Web | App | Recommend |
|---|---|---|---|
| Events section | "What's on" (nav), "Nights" (admin) | "Events" (tab), "Events" (admin) | "What's on" for members, "Nights" for admin, on both |
| RSVP | Count me in → Before you book → Book your place | Count me in → Before you RSVP → Confirm my spot | Count me in → Before you come → Count me in → You're going |
| Add someone | Add a gent / Add several from a list | Add guests | Add a gent |
| Promo photos tab | Sharing / Promo photos | Event assets | Sharing |
| Door | On the door | Door list | On the door |
| Club chat | Community chat | Community | Community chat |
| Past attendance | 40 came (public) / 40 were going (admin) | — | "40 came" |
| Create | Plan a night | Create event | Plan a night |

---

## iPhone Duo

Verified on the Duo simulator (iOS 27.2 runtime, Xcode 27.2 27B52), dev build, in three postures: open 180°, closed, and half open 110° (portrait). Not tested: inner landscape, Split View slots, the camera region, Dynamic Type sizes, VoiceOver, and keyboard or draft changes across postures. `set_keyboard` failed, and the simulator has a hardware keyboard attached.

**Working well:**
- The outer display uses the vertical side rail, and inner portrait uses horizontal bars, as Apple's bar table prescribes.
- An open night survives open → closed (pushed as a detail) → half open (back in the pane) with its selection intact.
- In half-open portrait, the even split lands in the gutter at the fold, so no content crosses the division.

| # | Finding | Fix | Shot |
|---|---|---|---|
| D1 | On the closed display (678×466 with an 84pt rail), the night page picks its two-column layout from `width >= 640` (`mobile/src/screens/EventDetail.js:115`), which uses the window width, not the usable width. The body text is squeezed to about 150pt ("This event is used / by automated tests / on dev…"). | Base `wide` on the container: `onLayout` width, or `width - insets.left - insets.right`. Choose the threshold from content needs (main column of at least 360pt plus aside), so 594pt stacks. | `app/15-folded-event-pushed-no-tab-rail.jpg` |
| D2 | When the Duo folds with a night open, the detail is pushed onto the root stack (`app/event/[id].js`), so the outer-display tab rail disappears. Admin pushes (door list) keep the rail. | Push the folded detail inside the Events tab's own stack (`app/(tabs)/events/_layout.js`), as admin does, so tab navigation stays reachable. Keep Back returning to the list. | `app/15-…`, `app/13-folded-door-list.jpg` |
| D3 | In inner portrait with nothing selected, half the screen is an empty "No night open" / "No chat open" pane. | Select a default in the pane: the next night on Events, the most recent unread chat on Chats. Or keep the single-column list until an item is chosen. Keep the selection above the layout branch, as now. | `app/03-events-split-empty-detail.jpg`, `app/06-chats-list-glass-toolbar.jpg` |
| D4 | After closed → half open, the list pane came back scrolled about 70pt further, with "Coming up" hidden under the bar. | Keep the list's scroll offset outside `SplitView` (a ref or store keyed by tab) and restore it when the list remounts after a posture change. | `app/16-half-open-110-split-restored.jpg` |
| D5 | The same header glass renders dark in the outer rail but light grey on the inner display (see H6). | Give the toolbar group an explicit navy tint so both postures match. | `app/14-folded-home.jpg` vs `app/01-home-admin-open.jpg` |
| D6 | A pane's grid columns should be even around a fold. The Events past-night grid is 2 columns per pane (fine). The members wall should keep an even count in each pane when split. | Snap the column count to even numbers in `app/members.js` when `canSplit`. | — |

---

## Expo guidelines

The app already does several things right:
- `NativeTabs` with SF Symbols and `minimizeBehavior`.
- Native stack headers with `headerTransparent` and Liquid Glass.
- Form sheets for RSVP and the cover picker.
- `react-native-safe-area-context` (35 uses).
- `contentInsetAdjustmentBehavior` (37 uses).
- `expo-image`, `expo-glass-effect`, `expo-haptics`, Reanimated 4.
- `userInterfaceStyle: 'dark'`.
- No core `Animated`, no `PanResponder`, no `SafeAreaView`, no legacy shadows.

These are the deviations:

| # | Guideline | Where (mobile/) | Deviation | Fix |
|---|---|---|---|---|
| E1 | Typography tokens (design-system) | 225 literal `fontSize` values across 19 sizes (10–44) in `app/` and `src/` | No type ramp, so sizes drift between screens (13/14/15/16/17 all used for body text). | Add `type` to `src/theme.js` (display, title, headline, body 17, subhead 15, caption 12 — Inter/system; `display` = Thelorin, for night names and sentences only). Add a `ThemedText` component and migrate screens. |
| E2 | Spacing and radius tokens | 161 literal padding/margin/gap values. Radius literals 3, 4, 5, 6, 11, 14, 22, 60. **No `borderCurve: 'continuous'` anywhere.** | Spacing and corners don't match from screen to screen. | Use `space.*` and `radius.*` from `src/theme.js`, adding steps that recur (for example 20). Add `borderCurve: 'continuous'` to every non-capsule radius (cards, tiles, sheets). |
| E3 | Colours live in the theme | Hardcoded colours outside `src/theme.js`: `night/Portrait.js` (13), `night/CoverImage.js` (12), `night/Faces.js` (6), `Glass.js`, `Button.js` (danger/outline rgba), `MessageBubble.js:142`, `_layout.js:78` (`#000`) | Brand tints duplicated as literals. | Move them into named theme tokens (`coverScrim`, `creditText`, `dangerFill`, `outline`). Fixed hex is fine for this dark-only brand app, but it should live in one file. |
| E4 | Native controls via `@expo/ui` | `src/components/Form.js` (RN `Switch`); `app/(tabs)/admin/event-form.js:4` (`@react-native-community/datetimepicker`) | Community and RN controls where `@expo/ui` has native ones. | `Switch` from `@expo/ui`. `@expo/ui/community/datetimepicker` as a drop-in. |
| E5 | Grouped rows | `src/components/ListGroup.js` (custom ListGroup/ListRow, with a text "›" chevron at line 30) | Hand-built Settings-style rows. The text chevron doesn't match the system one. | For short, fixed admin lists (settings, night actions, workspaces) use `@expo/ui` `List` + `Section`/`ListItem`. Keep FlatList for long lists. At minimum, draw the chevron with `Icon name="chevron.right"`. |
| E6 | Sheets and modals via the router or `@expo/ui` | `src/components/UploaderPrompt.js` (transparent RN `Modal` + `TextInput` + `KeyboardAvoidingView`); `src/components/PhotoViewer.js` (RN `Modal`) | Custom modals miss native sheet behaviour (detents, grabber, swipe to dismiss, Duo sheet placement). | Make the uploader prompt a `formSheet` route (as `rsvp` is) or `@expo/ui` `BottomSheet`. Make the photo viewer a `fullScreenModal` route (the `_layout.js:78` pattern already exists). |
| E7 | Link previews and context menus (router) | No `Link.Preview` / `Link.Menu` anywhere. Night cards, shelf tiles, member portraits and chat rows use plain `Pressable` + `router.push`. Message actions use a long-press handler. | Misses the iOS peek and context-menu conventions. | Wrap night tiles and member portraits in `<Link>` with `Link.Preview`. Add `Link.Menu` on chat rows (Mute, Archive) and night tiles (Add to calendar, Share). |
| E8 | Navigation structure (router) | `app/event/[id].js`, `app/member/[id].js`, `app/chat/[roomId].js` are root-stack routes pushed from inside tabs | Tabs disappear on push, which hits the folded rail (D2). | Move details into each tab's stack, or use shared group routes (`(events,home)/event/[id]`) as the router skill shows. |
| E9 | Safe area and scroll edge | `app/(tabs)/home/index.js`, `profile/index.js` (`disableAutomaticContentInsets`) | Content scrolls under the status bar and the floating bell with nothing behind them (H6). | Keep full-bleed covers, but add the scroll-edge effect or a top gradient after scroll. Make sure the first control clears `insets.top`. |
| E10 | Haptics: one per commit (animation) | `src/components/Button.js:13` (impact on **every** button press, "Not now" included); `src/components/Motion.js` `PressableScale` (selection haptic on every press, 23 uses, including plain navigation) | Haptics fire on ordinary navigation, which users learn to tune out. | Remove the default haptic from `Button` and `PressableScale`. Fire haptics only on commits: RSVP success (already in `rsvp.js:47`), door tick, send message, destructive confirm. |
| E11 | Animation API and springs | `src/components/Motion.js`: `PressableScale` uses `scale.value` and mass/stiffness springs. `Placeholder` loops with `withRepeat` and ignores Reduce Motion. `Rise` is unused. | Not compiler-safe, springs aren't from the skill's table, and the loop runs regardless of accessibility settings. | Press scale: a Reanimated CSS transition (`transform`, 120ms, `Easing.bezier(0.23,1,0.32,1)`) or `.get()`/`.set()` with `{ duration: 150, dampingRatio: 1 }`. Make `Placeholder` respect `useReducedMotion()` (static at 0.6 opacity). Delete `Rise`. |
| E12 | Dynamic Type | No `maxFontSizeMultiplier` on display text; Thelorin cover sentences go up to 44pt (`night/NightCover.js:25`); covers sized from `height * 0.56` (`welcome.js`) | At accessibility sizes, the Thelorin sentences and fixed-height covers will overflow or clip. Not tested in the simulator. | `maxFontSizeMultiplier={1.4}` on Thelorin display text (body stays fully scalable). Let covers grow with content (`minHeight`, not `height`). Test at AX3/AX5. |
| E13 | Platform idioms | `Platform.OS` (27 uses), `useContext` (6), only 2 `selectable` texts, no `tabular-nums` | Minor drift from the skill's conventions. | `process.env.EXPO_OS`; `React.use`. Make chat message text, venue addresses and member handles `selectable`. Use `fontVariant: ['tabular-nums']` on counters ("0 of 1 here", badges). |

---

## Not verified

- Keyboard behaviour in chat and forms. The hardware keyboard was attached and `set_keyboard` failed, so the composer focused without an on-screen keyboard.
- The app's welcome and sign-in screens. The `mcrgents.dev://welcome` deep link doesn't show while signed in, and I didn't sign out of the shared admin session. From code (`mobile/app/welcome.js`), the welcome screen still uses the old "website hero photo + wordmark + tagline" layout, not the cover and "Good to see you again." sentence the web login uses. Check it visually.
- Keyboard focus order on the web (focus styles were reviewed in CSS only), screen readers, and reduced motion on the web.
- Real "tonight" and "morning after" phases: dev has no night in those phases.
- Draft retention across posture changes, inner landscape, and Split View slots on the Duo.

## Appendix A: middle-dot strings in the app

`app/(tabs)/admin/events.js:24`, `reminders.js:72`, `beta.js:76,94,95`, `index.js:61,76`, `announce.js:113`, `members.js:132`, `photos.js:198`, `add-guests.js:148`, `add-to-event.js:51`, `door.js:172`, `event/[id].js:107,144,154,168,171`, `src/screens/AdminMember.js:215,231`, `app/(tabs)/admin/reports.js:60`, `app/member/[id].js:149` (member-facing: "· Both going").
