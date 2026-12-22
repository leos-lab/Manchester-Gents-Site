# Round 3: the iOS app as an admin (Graham, the organiser)

Reviewed on 2 December 2026, 00:05 to 00:40, on the dev build (`com.manchestergents.app.dev`) against https://dev.manchestergents.com.

- **Device:** iPhone Duo simulator "MG Review Duo 2" (`50E154BF-…`), signed in as the admin test member (Archie E2E) with `scripts/sim-sign-in.sh --admin`.
- **Postures:**
  - closed (outer, 466×678 pt; also 678×466 when rotated);
  - half open at 110° (669×951);
  - open portrait (669×951);
  - open landscape (951×669).
- **Left as asked:** hinge open at 180°, portrait, on the Admin overview, signed in as the admin test member.
- **Guidance applied:** the `iphone-duo`, `expo-native-ui`, `expo-ui`, `expo-router` and `expo-animation` skills.
- **Evidence:** in the scratch folder `/Volumes/claude/claude-501/-Users-leoleung--claude-spares-spare-ANNAy0/1d079569-6a51-460f-a809-20d58fadf0a0/scratchpad/review3/app-admin/`.
  - `shots/`: full-size screenshots. `small/` holds the same at 40%.
  - Name prefixes: `c…` closed, `h…` half open, `o…` open portrait, `l…` open landscape, `m…` member tabs.
  - `clips/`: `.mp4` recordings, each with a folder of frames and contact sheets (`*-sheet-*.png`).

---

## 1. Coverage

✓ works · ✗ problem (see Findings) · — not tried, with the reason

**Overview** (closed, half open, open portrait, open landscape)
- ✓ Night card, "Open the guest list" (✗ M10: lands above the list, not on it), meter (no capacity set, so hidden).
- ✓ Needs you: "Review" goes to Reports, "Choose a cover" opens the cover sheet. ✗ M11: "See who" opens the whole member list.
- ✓ Coming up and "Plan a night". ✓ Every row under Tools opens its screen.
- ✓ Bell in the header. Its badge cleared after opening the inbox.
- ✓ Pull to refresh.
- ✗ M3: after going back, the large title sits over the scrolled content. On the outer screen the title disappears when you scroll.
- ✗ M4: in landscape the title is out of line with the content.

**Nights** (closed, half open, open portrait, open landscape)
- ✓ Lead sentence, Coming up, Past nights, the "+" in the header, the "Plan a night" row, and opening a night.
- ✗ M5: no list-and-detail split on the open screen.
- ✗ L6: night rows have no chevron.

**A night's admin page**: e2e night, plus 2026 Autumn Event to look only
- ✓ "Add a gent" (✗ C1), "Add several from a list", Details, The cover, Sharing (✗ H1), Photos, On the door.
- ✗ M13: "Open the night's page" loses the tab bar.
- ✓ Guest row, then "See his details" and "Take off the guest list": confirmation checked, then cancelled.
- ✓ Unpublish and "Delete this night": confirmations checked, then cancelled.
- ✓ Rotating from landscape to portrait keeps the scroll position.
- ✗ L4 on past nights.

**Night form**
- Details for the e2e night: Name shortened to "E2", Save gave "Add a name". The edit was then discarded by dragging the sheet down; nothing was saved.
- "Plan a night":
  - added an end time and set Published on, then off again;
  - Save with an empty name gave "Add a name";
  - the sheet was dragged closed without saving.
- ✗ H2: publishing needs no confirmation.
- ✗ M6: alert-only validation and silent discard.
- ✗ M7: no Cancel.
- ✗ L5: date formats.

**Cover picker**
- ✓ Opens from the night page and from Needs you, with Cancel and Save.
- ✓ Source chips "This night", "At this venue" and "Promo photos". ✓ The empty-source hints.
- ✓ Focus-point frame and the wide and tall previews (looked at on a real night, then cancelled).
- ✓ "Upload a promo photo" opens the system picker. It was cancelled; nothing uploaded.

**On the door**: e2e night, with Alfie (test member A) going
- ✓ Ticked Alfie: the tick showed at once, with a haptic and "12.19am".
- ✓ Unticked him: back to "0 of 1 here".
- ✓ The Everyone, To come and Here chips.
- ✓ Search, its clear button and "Done".
- ✓ Long press opens the member's page.
- ✓ Empty states.
- ✗ C1: "Add a gent at the door" opens the broken sheet.

**Add guests (Add a gent / Add at the door / Add several) and Add to a night**
- ✗ C1: list overlapping, search dead.
- Picking Alfie changed the button to "Add 1 gent". I unticked him and did not press it.
- ✓ "Add several": paste box and "Add one gent instead".
- ✓ "Not signed up yet? Add him by Instagram handle": form opened and typed into, not submitted.
- ✓ "Add Bertie to a night": list, then "Add Bertie to E2E test event (ignore)?", cancelled. ✗ M7: no Cancel button.

**Messages (announce)**
- Filled in a title and message, chose the e2e night and "Everyone going".
- ✓ "Send to the 1 going" opened "Send this message?", and I cancelled.
- ✗ M8: no preview, and the confirmation is thin.
- ✓ The send button is now clear of the tab bar (round 2 #6 fixed).

**Reminders**
- ✓ List, search, and the "Remind" confirmation for Alfie, cancelled.
- ✗ M14: it targets the test night.
- ✗ L7: search capitalises the first letter.

**Reports**
- ✓ Report card, with the ban explained (round 2 #12 partly fixed).
- ✓ Dismiss and "Remove and ban from chat": confirmations checked, then cancelled. I left the report open: it's an e2e fixture, and other reviewers see it in "Needs you".

**App access**
- ✓ Empty state and the Decided list.
- ✓ Tapping a decided row asks "Send the install email again?". Cancelled. ✗ M15.
- No pending requests, so Approve and Decline couldn't be seen (look-only anyway).

**Members, search and a member's page**
- ✓ List. Search ✗ H3, plus ✗ L1 ("1 members").
- ✓ "Include people not signed up yet" switch: looked at, not toggled.
- ✓ "Add someone not signed up yet" form opened; nothing added. ✗ L8.
- ✓ Split view on the open screen, and the selection survives fold and unfold.
- Member page (Bertie, test member B):
  - ✓ Make admin, confirmed. ✓ Then "Remove as an admin", confirmed. This was undone.
  - ✓ "Remove Bertie from Manchester Gents": confirmation checked, then cancelled.
  - ✓ Edit details opened, then cancelled. ✗ L3.
  - ✓ "Add Bertie to a night", cancelled.
- "Send a password reset link" was not tried: it mints a live reset token and shows it in the share sheet, and the brief says never to capture tokens.
- Instagram and email rows were not tapped: they leave the app.

**Photos and a single photo**
- e2e night: ✓ empty state.
- 2026 Autumn Event (look only):
  - grid, featured strip ✗ M2;
  - opening a photo;
  - "Hide from the gallery", confirmation checked, then cancelled;
  - "Back to photos".
- ✗ M1: the header back button skips the grid.
- ✗ L9: the credit sits under the tab bar.
- Nothing was featured, used as the cover or hidden.

**Settings**
- ✓ Looked at both switches. Nothing was changed. ✗ M9.
- ✓ "Log everyone out": confirmation checked, then cancelled.
- ✓ "Requests to test the app" row.

**Sharing (share card)**
- ✓ Preview, fields and counters. Nothing saved. ✗ M16.
- ✗ H1: "Open the promo photos".
- ✓ "Done".

**Notifications** (admin bell)
- ✓ Unread and Read filters.
- ✓ Tapping "Beta request" opens App access.
- ✗ M12.

**Member tabs as an admin**
- ✓ Home: "For the team" (expected, admin only).
- ✓ What's on.
- Chats:
  - ✓ list and Community chat;
  - ✗ H4: admin megaphone. Looked at only, not tapped.
- ✓ Profile. ✗ L11.
- No admin-only screen or button turned up where members would see it.

**Clips**
1. `clip01-admin-nav-closed`: overview, Nights, night page, back twice.
2. `clip02-sheet-add-to-night-closed`: sheet opens, alert, drag down to close.
3. `clip03-posture-closed-to-open-member`: recorded the outer screen, so blank after opening; superseded by 8 and 9.
4. `clip04-rotate-event-landscape-to-portrait`.
5. `clip05-add-guest-sheet-open`: the broken layout from the first frame.
6. `clip06-sheet-drag-dismiss`.
7. `clip07-door-tick-untick`.
8. `clip08-posture-open-to-halfopen-members`.
9. `clip09-posture-halfopen-to-closed-members`: fold to stack.

**Data I changed, and how it was undone**
- Made Bertie (test member B) an admin, then removed him as admin. Back to a member.
- Ticked Alfie (test member A) as here on the e2e night, then unticked him.
- Shortened the e2e night's name in Details. The sheet was closed without saving, so it's unchanged.
- Side effect: opening the bell inbox marked the admin test member's notifications as read. That can't be undone, and it touches only that account.
- Alfie's and Bertie's places on the e2e night changed several times during my session, including a note "Round 3 review test note". That was the member-side reviewers, not me.

---

## 2. Findings

### Critical

**C1. "Add a gent" and "Add at the door" sheet: the list draws over the search box, the buttons float over the rows, and search can't be used**
- **Where:**
  - Night page: "Add a gent" and "Add a gent to start the guest list".
  - Door list: "Add a gent at the door".
  - Seen open (portrait) and half open.
- **Steps:** open the e2e night and tap "Add a gent", or open On the door and tap "Add a gent at the door".
- **What's wrong:**
  - The member rows start at the very top of the sheet, behind "Search name, @handle or email".
  - "Not signed up yet? Add him by Instagram handle" and "Choose who to add" sit in the middle of the list, on top of the Oscar and Rouven rows.
  - The list scrolls under the search box. Tapping the search box never focuses it, and a mis-tap there can tick the member drawn behind it.
  - Opening "Add several from a list" first and switching with "Add one gent instead" draws it properly. But the list is then cut short, with about a third of the sheet left blank below the button (`o10`).
  - On the night, Graham can't search 135 members for a walk-in. He has to scroll, and the buttons cover the names.
- **Evidence:** `shots/o05-add-gent-sheet-later.png`, `o06-add-gent-scrolled.png`, `h13-add-at-door.png`, `o12-search-focus.png`, `o14-search-tap2.png`, `o10-add-one-instead.png`; clip `clip05-add-guest-sheet-open`.
- **Fix:**
  - `mobile/app/(tabs)/admin/add-guests.js:168-217`: the root is a `View` with `flex: 1` (style line 223), with a `FlatList` that also has `flex: 1` (line 225), inside a form sheet whose height isn't fixed. The sheet lays it out with no height, so the children overlap.
  - Make the `FlatList` the root of the screen:
    - search in `ListHeaderComponent` with `stickyHeaderIndices={[0]}`;
    - the two buttons in a footer view outside the list, or as `Stack.Toolbar` items.
  - Give the route a fixed detent in `admin/_layout.js:18`: `{ ...sheetOptions, sheetAllowedDetents: [1] }`.
  - The same family of bug is noted in `event-form.js:124-127` ("In a form sheet, KeyboardAvoidingView mis-measures").
  - Check it from the door with a search typed in.

### High

**H1. Sharing: "Open the promo photos" opens behind the sheet, and "Done" then closes the wrong thing**
- **Where:** night page, then Sharing; open portrait.
- **Steps:** scroll to Promo photos and tap "Open the promo photos". Then tap "Done".
- **What's wrong:**
  - Nothing seems to happen. The gallery is pushed under the sheet: the header behind it changes to "Sharing" and "Add photos".
  - "Done" (`router.back()`) then pops that hidden gallery instead of closing the sheet, so it takes two taps to leave.
- **Evidence:** `shots/o38-promo-photos.png`, `o39-after-done.png`, `o40-after-done2.png`.
- **Fix:** `mobile/app/(tabs)/admin/share-card.js:126` and `:128`.
  - Close the sheet first (`router.dismiss()`), then push `/gallery/${id}?assets=1`. Or open the promo photos inside the admin stack.
  - Make "Done" call `router.dismiss()`.
  - Add a `SheetCancel` or Done in the header, as the cover sheet has.

**H2. Publishing a night from the form sends a phone notification to everyone without asking**
- **Where:** "Plan a night" and the night's Details sheet.
- **Steps:**
  1. Turn on Published. The button becomes "Publish the night".
  2. Tap it. It saves at once.
  3. On an existing night, turning Published off and saving unpublishes it, also without asking.
- **What's wrong:**
  - The switch's own text says "everyone with the app gets a notification on their phone".
  - The night page's Publish and Unpublish both ask first (`event/[id].js:63-71`). The form skips that.
  - A Graham-style mis-tap notifies all members.
- **Evidence:** `shots/h08-published-on.png`, `h09-published-off.png`.
- **Fix:** `mobile/app/(tabs)/admin/event-form.js:79-112`. When `form.published` differs from the loaded value (true for a new night), show the same `Alert` as `event/[id].js:63` / `:69` before saving.

**H3. Search boxes right under the header ignore taps on their top half**
- **Where:** Members search (open, split view), and the Add a gent search (C1).
- **Steps:**
  - Tap the middle or upper part of "Search name, @handle or email" on Members (y 119–120 pt): no focus, no keyboard.
  - Tap its lower edge (y 136 pt): it works.
  - The door list's search, which sits lower, works first time.
- **What's wrong:** Graham taps a little high, gets nothing, and thinks search is broken.
- **Evidence:**
  - `shots/o74-members-search.png`: typed "alfie", and nothing appeared.
  - `shots/o76-members-search2.png`: worked when tapped lower.
- **Fix:**
  - Likely cause, not confirmed: the transparent native header's hit area runs below its visible edge and covers the first input in `contentInsetAdjustmentBehavior="automatic"` lists.
  - Simplest: put Members search in the header with `Stack.SearchBar` / `headerSearchBarOptions`, the `expo-router` skill's pattern. Or add `paddingTop: space.md` above the first input in `mobile/app/(tabs)/admin/members.js:88` and `add-guests.js:171`.
  - Then re-test taps across the whole field.

**H4. Chats: an unlabelled megaphone sends an announcement to every member with no confirmation**
- **Where:** Chats tab, Community chat composer, admin only.
- **What's wrong:**
  - Tapping the megaphone sets "Announcement to every member…". The next Send pushes it to everyone.
  - The Messages tool asks "Send this message?", but this route doesn't ask anything.
  - The icon has no words. Round 2 found Graham is put off by wordless icons.
- **Evidence:** `shots/m04-chats.png`. Not tapped, for safety.
- **Fix:** `mobile/src/screens/ChatRoom.js:635-644` and the send at `:247`.
  - When `announce` is on, confirm with the count: "Send to all 135 members' phones?".
  - Label the toggle ("Announce"), or move announcing to the Messages tool only.

### Medium

**M1. From a single photo, the header back button skips the photo grid**
- **Where:** night page, then Photos, then a photo.
- **What's wrong:** ‹ in the header goes straight back to the night page, losing the grid and its scroll position. Only the "Back to photos" button at the bottom returns to the grid.
- **Evidence:** `shots/o46-single-photo.png`, `o49-after-photo-back.png`.
- **Fix:** `mobile/app/(tabs)/admin/photos.js:178-202` keeps the open photo in state. Either:
  - push a route for it (as `admin/photo` does for member photos); or
  - intercept the back with `usePreventRemove`, calling `setOpen(null)`.

**M2. "5 featured" but only three featured thumbnails**
- **Where:** Photos for 2026 Autumn Event.
- **What's wrong:** the strip only shows featured photos that are on the first loaded page.
- **Evidence:** `shots/o45-photos-real.png`.
- **Fix:** `photos.js:209`. Build `strip` from the featured IDs, fetching missing ones, not from `photos`.

**M3. Admin overview: the large title sits over the content after going back, and vanishes on the outer screen**
- **Where:** all postures.
- **Steps:**
  1. Scroll the overview and open any tool.
  2. Go back. "Admin" sits in a translucent band over the scrolled rows; "Choose a cover" shows through it.
  3. On the outer screen, scrolling instead removes the title entirely, with content up to the top edge.
- **Evidence:** `shots/c07-back-to-overview.png`, `c11.png`, `c02-overview-scroll1.png`, `l01-overview-landscape.png`, `l11-admin-root-landscape.png`; clip `clip01`.
- **Fix:**
  - In `mobile/app/(tabs)/admin/index.js:73-80`, `<NotificationToolbar />` is rendered before the `ScrollView`.
  - `expo-native-ui` says the scroll view must be the first child of the route for large-title tracking. Render the toolbar after the `ScrollView`, or through `Stack.Screen` options, and re-check the pop.

**M4. Wide layouts: the page title doesn't line up with the content column**
- **Where:** open landscape, on the overview and Nights.
- **What's wrong:** "Admin" and "Nights" sit at x = 24 pt, while the capped content column starts at x ≈ 132 pt.
- **Evidence:** `shots/l02-overview-landscape-top.png`, `l04-nights-landscape.png`.
- **Fix:** align the header title or large title with the column's leading edge (the iphone-duo design rules: align headings and content consistently). Or let admin lists use the full width, as On the door does (`l12`).

**M5. Nights doesn't use the second pane on the open screen**
- **Where:** open portrait and landscape.
- **What's wrong:** Members and What's on show list and detail side by side. Nights replaces the whole screen with the night page, so Graham loses the list.
- **Evidence:** `shots/o42-nights-portrait.png`, `l04`.
- **Fix:** use `SplitView` / `useSplit` in `mobile/app/(tabs)/admin/events.js` as `members.js` does. Select the next night by default, so the detail pane is never empty.

**M6. Night form: errors only as alerts, and edits thrown away silently**
- **Steps:**
  1. In Details, shorten the name and tap "Save changes" at the bottom. An alert says "Add a name", with the Name field scrolled out of sight and not marked.
  2. Drag the sheet down: all edits are lost without a "Discard changes?".
- **Evidence:** `shots/o31-validation-name.png`, `o32-after-discard.png`.
- **Fix:** `event-form.js:81-86`.
  - Show the message under the field and scroll to it.
  - When the form is dirty, block the swipe (`gestureEnabled: false` / `isModalInPresentation`) and confirm on Cancel. This follows the `iphone-duo` and HIG sheet rules: confirm when dismissal would discard work.

**M7. Most admin sheets still have no Cancel button**
- **Where:**
  - Add a gent / Add at the door / Add several;
  - Add to a night;
  - Details / Plan a night;
  - Sharing (only "Done" at the very bottom).
- **What's wrong:**
  - The only way out is the grabber. Graham doesn't know to drag.
  - Round 2 added Cancel to member sheets and the cover sheet, not these.
  - On the outer screen these sheets have no vertical bar at all (`c23`).
- **Evidence:** `shots/c23-add-to-night-sheet.png`, `o28-details-form.png`, `o36-sharing.png`.
- **Fix:**
  - Add `<SheetCancel />` to `add-guests.js`, `add-to-event.js`, `event-form.js` (with Save as its `done` action, as `cover.js:172` has) and `share-card.js`.

**M8. Messages: the "Send this message?" confirmation doesn't show the message, the count, or the chat post**
- **What's wrong:**
  - The alert only says "It goes to the phones of everyone going to E2E test event (ignore)".
  - It doesn't say how many people, or that it's also posted in the night's chat (shown in small grey text only on the composer).
  - There is no preview of what lands on a phone.
- **Evidence:** `shots/o54-send-confirm.png`, `o53-messages-bottom.png`.
- **Fix:** `mobile/app/(tabs)/admin/announce.js:64`:
  - put the title and the first line of the message in the alert;
  - add the number ("1 gent", "135 members") and "It's also posted in the night's chat.";
  - optionally show a notification-style preview card above the button.

**M9. Settings switches change things for everyone with one tap**
- **What's wrong:** "Ask members to accept it" and "Show the coming-soon page" save as soon as they're toggled, with no confirmation. A mis-tap hides the site from visitors, or stops photography-notice acceptance.
- **Evidence:** `shots/o66-settings.png`. Not toggled.
- **Fix:** `mobile/app/(tabs)/admin/settings.js:48-64`. Confirm before saving, with what it does ("Visitors will see the coming-soon page instead of the site").

**M10. "Open the guest list" opens the night page with the guest list out of sight**
- **What's wrong:** the guest list is below the cover, the "Add a gent" button and seven tool rows.
- **Evidence:** `shots/o92-open-guest-list.png`.
- **Fix:** `mobile/src/components/admin/overview.js:112`. Pass a param that scrolls to the "going" group in `event/[id].js:204`, or move the guest list above the tool rows.

**M11. "See who" doesn't show who**
- **What's wrong:** "Four gents joined this week, and three haven't added a reference photo. See who" opens the full 135-member list in its normal order.
- **Evidence:** `shots/o73-see-who.png`.
- **Fix:** `overview.js:237-238`. Link to Members with a filter (new this week, no reference photo), and support it in `members.js`.

**M12. Notifications inbox is confusing for an organiser**
- **What's wrong:**
  - Opening it marks everything read, but the list still says "Unread 60". "Read" says "Nothing yet", with copy meant for an empty inbox ("Announcements, reminders and new nights will appear here").
  - Under "Yesterday" the rows show "Tue" instead of a time.
  - Older admin items say "RSVP: E2E test event" and "Beta request". Elsewhere the app says "Going to…" and "App access".
- **Evidence:** `shots/o69-notifications.png`, `o71-notif-read.png`.
- **Fix:** `mobile/app/notifications.js:13-32, 61-62, 108`.
  - Name the first filter "New this visit", or move items to Read when the screen opens.
  - Give the Read tab its own empty text.
  - Show times under Today and Yesterday.
  - Map the old server titles to current wording.

**M13. "Open the night's page" leaves the Admin tab**
- **What's wrong:**
  - It pushes the root `/event/[id]` route, so the tab bar and rail disappear, leaving only a back button.
  - Round 2 made details open inside the current tab everywhere else.
- **Evidence:** `shots/l09-night-page-as-member.png`.
- **Fix:** `mobile/app/(tabs)/admin/event/[id].js:200`. Use the tab-route helper (`src/lib/tabRoutes.js`), or add an `admin/night/[id]` re-export.

**M14. Reminders and the overview treat the test night as "the next night"**
- **What's wrong:**
  - Reminders lists 134 real members about "E2E test event (ignore)", with "Test site: this will notify real members."
  - The overview card leads with "Next: the E2E test event (ignore)".
  - One confirmed tap sends a real person an email about a fake night. This is dev and UAT only, but a test night should never be a reminder target.
- **Evidence:** `shots/o56-reminders.png`, `o72-overview-top.png`.
- **Fix:**
  - Skip `isTest` nights in `adminNight` / `comingUp` (`overview.js`) and in the reminders API's choice of night.
  - Or show test nights with a "Test" tag and allow reminders to test members only.

**M15. App access: decided rows look like links but resend an email**
- **What's wrong:** each decided row has a chevron. Tapping it asks "Send the install email again?", so a mis-tap emails someone.
- **Evidence:** `shots/o64-app-access-row.png`.
- **Fix:** `mobile/app/(tabs)/admin/beta.js:98-106`. Remove the chevron and add a small "Send again" text button. Show the member's name, not only the @handle.

**M16. Sharing preview doesn't show this night**
- **What's wrong:**
  - The hint says "It uses the night's cover". The preview is a plain navy card reading "Manchester Gents / Manchester Gents / Relaxed nights out at The Lodge…", without the night's title or photo.
  - The default detail line says "Tuesday, 1 January 2030". The rest of the app writes "Tuesday 1 January 2030".
- **Evidence:** `shots/o36-sharing.png`.
- **Fix:** check what the preview image URL in `share-card.js` (around lines 85-110) asks for. It may get the site-wide card for test nights. Make the hint match. Drop the comma in the default detail line.

### Low

- **L1. "1 members".** The Members count under a search: `mobile/app/(tabs)/admin/members.js:115`. Use "1 member", or words: "One member". Evidence: `o76`.
- **L2. "0 nights", then "No nights yet".** On a member's page: `mobile/src/screens/AdminMember.js:223`. Use "Nights" as the heading, or "No nights yet" alone. Evidence: `c20`.
- **L3. Admin edit switch says "Show his first name / Members can see Bertie's first name."**
  - Everywhere else, the web admin included, it's "Show … full name to members" (`components/admin/MemberDetailsForm.js:64`). Round 2 marked this item fixed, but the app admin didn't get it.
  - Fix: `AdminMember.js:195`. Evidence: `c21-edit-details.png`.
- **L4. Past night page.**
  - Heading "40 going" while the card says "40 were going".
  - "Add a gent" stays the primary gold button on a night that's over.
  - Fix: `event/[id].js:204`, and the primary action. Evidence: `o43-autumn-event.png`.
- **L5. Date pickers in one form use two formats and the 24-hour clock.**
  - Starts "16 Dec 2026, 19:00" and Ends "16/12/2026, 23:00". The rest of the app says "7pm".
  - Source: `mobile/src/components/admin/AdminUI.js:117,128`. The compact picker picks its own format; give both the same width or style, and consider a 12-hour locale. Evidence: `h06-ends-added.png`.
- **L6. Night rows in Nights and Coming up have no chevron.** Tool rows have one, so the nights don't look tappable. Source: `AdminUI.js:24-41`.
- **L7. Reminders search capitalises the first letter ("E2e").** Add `autoCapitalize="none"` at `reminders.js:68`. Evidence: `o58`.
- **L8. Members "Add someone not signed up yet" can't be closed.** Once opened, nothing folds it away. Add a "Cancel" ghost button at `members.js:105-113`. Evidence: `o75`.
- **L9. Single photo: "Shared by …" sits under the floating tab bar until you scroll.** Add bottom clearance under the photo. Evidence: `o46`.
- **L10. Cover wording against what Graham sees.** Needs you and the Nights lead say the e2e night "still needs a cover", while every thumbnail and card shows a photo (the home page photo). "Using the home page photo; choose its own" reads truer. Evidence: `c05`, `o42`.
- **L11. Profile tab leads with the test night.** "Your next night: E2E test event (ignore)", with "Count me in". Round 2 says test nights never lead. This is member-side but seen here. Evidence: `m05-profile.png`.
- **L12. Members split view details.**
  - The blurred header band covers only the list pane, while the title is centred across both.
  - On return or rotation the search box is scrolled up under the header.
  - The detail pane keeps showing a member who no longer matches the search.
  - Evidence: `o80-reopened.png`, `l10`, `o76`.
- **L13. The photo picker shows "Location Included".** Check that promo and cover uploads strip GPS before they reach Pinstripe (compliance). Evidence: `o34-picker.png`.
- **L14. Settings mixes "Log everyone out" with "signs every member out" / "Sign-ins".** Pick one verb.

---

## 3. Summary

The admin tab now reads like the website's.
- **What works well:**
  - The overview, Needs you and Tools are plain sentences.
  - Every destructive action I tried has a clear confirmation:
    - delete or unpublish a night;
    - remove a member;
    - make or remove an admin;
    - take someone off a list;
    - ban;
    - hide a photo;
    - log everyone out;
    - remind someone;
    - send a message.
  - The door list ticks and unticks instantly, with a haptic and a time.
  - On the Duo:
    - Members keeps its selection when folded (fold-to-stack worked) and unfolded;
    - nothing broke in half-open or landscape;
    - the cover picker's focus-point editor is good.
- **The organiser's on-the-night flow is broken:**
  - "Add a gent" and "Add at the door" draw the member list over the search box and buttons, and search can't be focused (C1).
  - Search boxes under a header ignore taps on their top half (H3).
- **Sends with no confirmation:**
  - publishing from the night form (H2);
  - the megaphone in chat (H4);
  - the Settings switches (M9).
- **Dead ends:**
  - Sharing's "Open the promo photos" opens behind its own sheet (H1);
  - a photo's back button skips the grid (M1);
  - most admin sheets have no Cancel (M7).
- **Fix first:** C1, H1 to H4, then M3 and M7, which Graham meets every time he uses the tab.

---

## 4. Recheck (app commit de06773), 2 December 2026, 02:41 to 03:00

- **Device and account:** same simulator. I signed in again as the admin test member, because the new build had signed me out.
- **Postures:** open portrait, open landscape, half open (110°) and closed. Two fold transitions were recorded.
- **Evidence:** screenshots `shots/r…png`, clips `clips/rclip01-door-tick-bertie`, `clips/rclip02-fold-nights-split-to-closed`.
- **Left as asked:** hinge open at 180°, portrait, on the Admin overview.

**Data changed in the recheck, and undone**
- I added Bertie (test member B) to the e2e night with "Add a gent", ticked him at the door and unticked him. Then I took him off the guest list. The night is back to "No one's going yet".
- The e2e night's Details:
  - Name shortened to "E2" (validation shown), then typed back to the original.
  - Published turned off, which showed the Unpublish confirmation. Cancelled, then the edits were discarded.
  - Nothing was saved.
- "Plan a night": filled in as "Review draft do not save" with Published on. Publish asked first; I cancelled, then chose Discard. Nothing was created.
- Settings: "Show the coming-soon page" asked first; I cancelled and the switch went back.
- Messages, reminders and app access: confirmations only. Nothing was sent.
- Not repeated: I didn't toggle admin on member B, or ban or dismiss anything.

### Each finding

| ID | Status | Evidence |
|---|---|---|
| C1 Add a gent sheet overlaps, search dead | **Fixed** | Full-height sheet: Cancel and Add in the header, search at the top, a hint line, then the list (`r04`). Search focused at once and filtered "bert" (`r05`). Ticking changed the header button to "Add 1" and the hint to "Bertie is ticked…" (`r06`). Adding worked (`r07`). Same on "Add at the door" open (`r11`) and on the outer screen (`r64`). |
| H1 Promo photos open behind Sharing | **Fixed** | The gallery now opens in front, with "Add photos" (`r22`). Back returns to the night page, so the sheet closes first. Sharing has Cancel and Save in the header (`r20`). |
| H2 Publishing from the form doesn't ask | **Fixed** | New night: "Publish Review draft do not save? … Every member with the app gets a notification on their phone (the club has 135 members)", with Cancel / Publish (`r79`). Details: turning Published off asks "Unpublish …?" (`r17`). The switch text says "You'll be asked before it goes out" (`r77`). |
| H3 Search ignores taps on its top half | **Fixed** | Members search is now the native header search bar, and it focused on the first tap, closed and open (`r34`, `r66`). The Add a gent search focused at y = 190 (`r05`). |
| H4 Chat megaphone sends with no confirmation | **Fixed** (label seen; confirmation from code) | The toggle now reads "Announce" (`r52`). `ChatRoom.js` `confirmAnnouncement` asks "Send an announcement to … ?" with a preview. Not tapped through, because it's the real Community chat. |
| M1 Photo back skips the grid | **Fixed** | Header ‹ from a photo returns to the grid (`r31`, `r32`). |
| M2 "5 featured" shows 3 | **Fixed** | Five featured thumbnails (`r30`). |
| M3 Large title over the content | **Fixed** | The large title is replaced by a standard "Admin" title. It stays visible after going back and on the outer screen (`r26`, `r62`). |
| M4 Landscape title out of line | **Fixed** | The overview content is now leading-aligned under "Admin" (`r56`). See new L-R3. |
| M5 Nights without a split | **Fixed** | Nights is list and detail on the open screen. The next night opens by default (`r27`). Selecting a past night shows it (`r29`, landscape `r58`). Folding pushes the selected night with Back to the list (`r60`, `r61`; clip `rclip02`). |
| M6 Alert-only validation, silent discard | **Fixed** | Saving from lower in the form scrolls to Name, outlined in red, with "Add a name of at least 3 characters." under it (`r13`). Cancel on a changed form asks "Discard your changes? / Keep editing / Discard" (`r14`). Swiping the sheet down is blocked (`r15`). |
| M7 Admin sheets without Cancel | **Fixed** | Cancel is in the header on Add a gent, Add at the door, Details / Plan a night (with Save or Publish), Sharing and "Add Bertie to a night" (`r04`, `r11`, `r12`, `r20`, `r41`). |
| M8 Send confirmation thin | **Fixed** | "Send to the 1 gent going to E2E test event (ignore)? On their phones: Review test "Not sent". It goes as a notification. It's also posted in the night's chat." (`r44`). |
| M9 Settings switches save on one tap | **Fixed** | "Show the coming-soon page? … Cancel / Show it". Cancel puts the switch back (`r48`, `r49`). "Log everyone out" is now "Sign everyone out" (L14). |
| M10 "Open the guest list" lands above the list | **Not checked on screen** | The overview no longer has a night card while the only coming night is a test night (`r02`). In code, `overview.js:113` now passes `?focus=guests`, and `AdminNight.js:42-49` scrolls to the list. |
| M11 "See who" shows everyone | **Fixed** | Opens Members filtered "Joined this week", with "4 joined this week. 3 without a reference photo, shown first." and a chip to clear it (`r33`). See new M-R2. |
| M12 Notifications | **Fixed** | Filters "New 3 / Earlier". Earlier has its own list with times under Yesterday ("7.08pm"). The words are "App access request" and "Going to …" (`r53`, `r54`). |
| M13 Night page leaves the tab | **Fixed** | "Open the night's page" keeps the tab bar (`r25`). |
| M14 Test night as the next night | **Fixed** | The overview says "No nights coming up." (`r02`). Reminders says "No night coming up" (`r46`). The test night is still listed under Coming up, which is right for admins. See new L-R1. |
| M15 App access rows resend email | **Fixed** | Rows have a separate "Send again" button. Tapping the row does nothing (`r50`, `r51`). The member's name still isn't shown (part of the suggested fix, minor). |
| M16 Sharing preview | **Fixed** | For the test night it explains "…is a test night, so a link to it shows the club's card" (`r20`). A real night shows its own cover and words (`r28`). The detail line has no comma. |
| L1 "1 members" | Fixed | "1 member" (`r66`). |
| L2 "0 nights" | Fixed | "Nights / No nights yet" (`r75`). |
| L3 Name switch wording | Fixed | "Show Bertie's full name to members / Off: members see only @mg_e2e_bertie." (`r36`). |
| L4 Past night heading and primary | Fixed | The primary is "Choose the photos", and "Add a gent" is a row "Someone who came but wasn't on the list" (`r29`). The heading is "were going" (`AdminNight.js:227`). |
| L5 Date picker formats | **Still open** | "16 Dec 2026 / 19:00" (`r76`). |
| L6 Night rows without a chevron | Fixed | Chevrons on night rows (`r27`, `r02`). |
| L7 Reminders search capitalises | Fixed in code | `autoCapitalize="none"` (`reminders.js:98`). Not reachable: there's no night to remind about. |
| L8 Add-someone form can't be closed | Fixed | There's now a "Cancel" (`r40`). |
| L9 Photo credit under the tab bar | Fixed | The photo is smaller and the credit is visible (`r31`). |
| L10 "Still needs a cover" | Fixed | The Nights lead is now "One night coming up." Rows say "Using the home page photo until you choose one." (`r27`). |
| L11 Profile leads with the test night | Fixed | "No nights on your list yet. The next night is on its way." (`r82`). |
| L12 Members split details | Partly | Search is in the header and the state survives fold and unfold (`r70`). The detail pane can be empty, and an old selection can survive a filter (see M-R2). |
| L13 Photo picker "Location Included" | Not rechecked | No upload was done. |
| L14 Log out wording | Fixed | "Sign everyone out" (`r47`). |

### New problems in the recheck

**Medium**
- **M-R1. Closed screen: the Nights "+" button sits under the tab rail.**
  - Where: closed (outer, 678×466), Nights.
  - What's wrong: the "Plan a night" "+" in the header column is half covered by the top of the floating rail (the Home button). Tapping its lower half hits Home.
  - Evidence: `shots/r61-closed-nights.png`, crop `shots/r61-crop.png`.
  - Fix: on the outer screen, `HeaderActions` in `admin/events.js` should go in the vertical bar's own stack above the rail with a gap. Or move "Plan a night" into the list only; it's already a row under Coming up.
- **M-R2. Members: the detail pane opens empty, and a stale selection survives filters.**
  - Steps: from "See who", the open screen shows "No member open / Choose a member from the list" (`r33`).
  - What's wrong:
    - Elsewhere two-pane views open something.
    - After searching "bert" and clearing it, the pane still shows Bertie. Opening Members again from Tools also shows Bertie selected (`r39`), carried over from the filtered view.
  - Fix: in `admin/members.js`, select the first row by default when nothing is selected or the selection isn't in the list.

**Low**
- **L-R1. The overview contradicts itself.** "No nights coming up. Plan the next one…" is right above "Coming up: E2E test event (ignore)" (`r02`). Mark test nights with a "Test" tag in Coming up, or say "No real nights coming up" when only test nights exist.
- **L-R2. Members search on the outer screen is wider than the list column.** The search bar runs about 20 pt past the right edge of the list cards (`r65`).
- **L-R3. Admin screens in open landscape leave a wide empty band.** The content is capped and leading-aligned. Overview, App access and settings leave roughly 300 pt empty on the right, beside the rail (`r55`, `r56`). Acceptable, but a two-column overview (Needs you | Tools) would use the space.
- **L-R4. "Plan a night" from the overview opens in front of the overview, not Nights.** After Discard you're back on the overview. That's fine, but the sheet's background header reads "Admin" with a dimmed bell (`r76`). Not a bug, just noted.

### Summary of the recheck
- Every Critical, High and Medium finding from the first pass is fixed, except M10, which I couldn't reach on screen (fixed in code).
- Of the Lows, L5 (date formats) is still open and L12 is partly fixed.
- The fixes broke nothing I could find on the reworked screens, in any posture.
- Two new Medium issues:
  - the Nights "+" is half covered by the rail on the outer screen;
  - Members can open with an empty or stale detail pane.
