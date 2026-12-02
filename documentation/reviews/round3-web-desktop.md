# Round 3: website on a laptop and tablet, members' and admin pages

Reviewed 2 December 2026 on https://dev.manchestergents.com, in the Claude desktop app's built-in browser, signed in as Leo (admin). One tab of my own, emulated at **1440×900** (every page), **1024×768** and **768×1024** (the main pages). Personas: Mark (45, laptop), Alfie (member), Graham (60, organiser) and the designer.

**Screenshots:** `/Volumes/claude/claude-501/-Users-leoleung--claude-spares-spare-ANNAy0/1d079569-6a51-460f-a809-20d58fadf0a0/scratchpad/review3/web-desktop/shots/`. File names below are in that folder.

**Not covered:**
- **Signed-out desktop pages.** They need Leo signed out, so they were skipped. The phone reviewer covers them.
- **Downloads:** Save photo, Download N and Export the list. These download files, so they weren't clicked.
- **File pickers:** Add your photos, Choose a different photo, Upload photos. Each was opened as far as its own prompt, then cancelled. No picker was opened.
- **Leo's own settings:** Mute, the email switch, Remove photo, Use my reference photo, Sign out, Change password (opened and cancelled), Delete your account (opened and cancelled).
- **Feature it on a photo.** The only nights with photos are real nights.

**How I kept it safe:**
- Before every button that sends something or deletes something, I replaced `window.fetch` in my tab so that any non-GET request was rejected. I then opened the button to its confirmation and cancelled. That's how I found that **Remind** has no confirmation: its request was the one my guard caught.
- No announcement, reminder, message, report, ban or approval went out.

**Changes made and undone:**
1. Added test member **Alfie E2E** to the e2e night from the guest list, ticked him in on the door, unticked him, then removed him (confirmed). He is off the list again.
2. Tried to save "Goes by = Bert" on test member **Bertie E2E**. The save failed (finding H1), so nothing changed. I reloaded and checked the fields are as before.
3. Organiser tools: switched on, then off again. This is localStorage in my tab only.
4. I did **not** count Leo in to the e2e night. `createRsvp` pushes to every admin and fires the Make webhook (`lib/rsvp.js:73-96`), and that would reach real admins (H3). I went as far as Before you come, checked the form and Tab order, then pressed Not now.

**Other reviewers were working at the same time.** While I was testing, someone ticked and unticked Alfie on the door, counted Bertie in to the e2e night with the note "Round 3 review test note", and cancelled Alfie. Those weren't my changes, and I left them as they were.

---

## 1. Coverage

✓ works · ✗ problem (see the finding) · — not tried, with the reason

### Member pages

| Page | 1440 | 1024 | 768 | Controls tried |
|---|---|---|---|---|
| Nav (every page) | ✗ | ✓ | ✗ | Links ✓, hover/focus ring ✓, account menu ✓ (Escape and click outside close it, focus returns), Organiser tools toggle ✗ (M14), bell ✓. Flash of the signed-out nav ✗ (M1). Menu under the cover credit ✗ (M11). Sign out — (not clicked). No skip link ✗ (L) |
| /dashboard | ✓ | ✓ | ✓ | See what's on ✓, member tiles ✓, "and 91 more" ✗ (L), night cards ✓, Every past night ✓, Tab order ✓ |
| /events | ✓ | ✗ | ✓ | Night strip ✓, past cards ✓ (they open the photos), hover ✓. 1024 hero fills the screen ✗ (L). "Say you're coming" ✗ (M15) |
| /events/e2e-test-event | ✓ | ✓ | ✓ | Count me in → Before you come ✓, Show them / Hide them ✓, note field label and hint ✓, Tab order ✓, Not now ✓ (focus lost ✗ M9), blank hero frame ✗ (L). Final Count me in — (not clicked, see H3). Directions ✓ |
| /events/2026autumn (past) | ✓ | ✓ | ✗ | See the photos ✓, photo grid links ✓, All 40 on the guest list ✓, names link to members ✓, "and 35 more" ✗ (L), Last time here ✓. Cover loads late ✗ (M10) |
| /events/…/photos | ✗ | ✗ | ✓ | Grid ✓, hover select ✓, select → Download 1 ✓ (bar scrolls away ✗ M7), lightbox ✓ (focus ✗ H6), ←/→ ✓, Escape ✓, Report (validation, Escape layering) ✓, Add your photos prompt ✗ (M8), Check for new photos ✗ (M6), Back to the night ✓, empty night ✓. Window focus reloads the grid ✗ (H5) |
| /members | ✓ | ✓ | ✓ | Search ✓ (slow full reload, L), Everyone / New / Been to a night with you ✓, Show more keeps scroll ✓, tiles ✓. Count 135 vs 134 ✗ (L) |
| /members/[id] | ✓ | ✓ | ✓ | Instagram link ✓, Message ✓ (link), Report dialog ✓ (Escape ✓, focus returns ✓), night cards ✓ |
| /chat | ✗ | ✓ | ✗ | Room list ✓, Active / Unread / Archived ✓, search field ✓, New chat ✗ (M12), New group ✓ (Cancel ✓), Info ✗ (M12), message ⋯ menu ✗ (M12), See the night ✓, closed chat ✓. Composer and announcement box — (not sent). Photo button — (picker). Mute — (Leo's setting) |
| /notifications | ✗ | — | ✓ | Rows link to /admin ✓. Flooded by e2e noise ✗ (H3) |
| /profile | ✓ | ✓ | ✓ | See your profile as others do ✓, Edit photo and bio ✓ / Done ✓, Change name ✓ / Cancel ✓, Change phone ✓ / Cancel ✓, Add other way ✓ / Cancel ✓, Replace reference photo ✓ → Adjust the crop ✗ (M13) → Cancel ✓, Read it again ✓, Read them again ✓, Change password ✓ / Cancel ✓, Delete your account (panel ✓, Keep my account ✓). Inline editors don't move focus ✗ (M9) |

### Admin pages

| Page | 1440 | 1024 | 768 | Controls tried |
|---|---|---|---|---|
| Admin sidebar | ✓ | ✓ | ✗ | Every link ✓, sticky ✓, active state ✓, focus ring ✓ (a few default blue rings, L). Doesn't collapse at 768 ✗ (H7) |
| /admin (Overview) | ✓ | ✓ | ✓ | Plan a night ✓, Review ✓, Choose a cover ✓, See who ✓, Coming up row ✓. "No nights coming up" above a night coming up (L, test data) |
| /admin/events | ✓ | ✓ | ✓ | Search ✓ (empty "Coming up 0" section shown ✗ L), Coming up / Drafts / Past nights / All ✓, Guest list ✓, Edit ✓, Photos ✓ |
| /admin/create-event | ✓ | — | ✓ | Validation for name ✓ and date ✓ (error at top ✗ M4; placeholders look filled ✗ M3), past date accepted ✗ (L), cover chips ✓, More options ✓, left without saving: no warning ✗ (M2). Nothing created (checked) |
| Night /admin: Guest list | ✓ | ✓ | ✗ | Add a gent ✓ (focus ✓), Add several from a list ✓ / Cancel ✓, Everyone / Special requests / First night ✓, search ✓, Remind ✗ (H2), Remove confirmation ✓ |
| Night /admin: Details | ✓ | — | — | Validation ✗ (M4), Discard changes ✓, tab switch loses edits ✗ (M2), cover chips ✓ (cover copy ✗ M5), More options ✓, Delete night confirmation ✓ (Escape ✓, focus on Cancel ✓), Save bar not sticky ✗ (M2) |
| Night /admin: Sharing (= /assets) | ✓ | — | — | Previews ✓, photos link preview broken ✗ (H4). Save the photos link preview — (real night) |
| Night /admin: Photos | ✓ | — | — | Empty state for a future night ✓ |
| Night /admin/door and /admin/door | ✓ | — | — | Tick ✓, untick ✓, Find a name ✓ (no match ✓), Add someone at the door ✓ / Close ✓. /admin/door goes to the next night ✓ |
| /admin/members | ✓ | ✓ | ✗ | Search ✓, all 7 filters ✓, both sorts ✓, rows ✓, Add profiles panel ✗ (L, pushes the page) / Close ✓. Header not sticky ✗ (L). 768 table cut ✗ (H7) |
| /admin/members/[handle] (Bertie) | ✓ | — | ✗ | Save changes ✗ (H1), confirmations for remove access, stop posting, make admin, mark not signed up and remove ✓ (Escape ✓, focus on Cancel ✓), avatar initial ✗ (L). Make a reset link — (copies to the clipboard). 768 ✗ (H7) |
| /admin/photos | ✓ | — | ✓ | Night list ✓ (cut off ✗ L), All / Featured ✓, select ✓, sticky selection bar ✓, Hide confirmation ✓ (copy ✗ M16), Use as a cover ✗ (M17), Cancel ✓. Feature it — (real nights only) |
| /admin/messages, /announcements, /rsvp-reminders | ✓ | — | ✓ | Night select ✓, audience radios ✓, email switch — (not needed), validation ✓, Send confirmation ✓ (copy ✗ M18), cancelled. Per-row Remind ✗ (H2). The aliases preselect the right audience ✓ |
| /admin/chat-reports | ✓ | — | — | Report thread ✓, Remove message confirmation ✓, Remove and ban confirmation ✓. Dismiss sends at once, without a confirmation (fine), error shown raw ✗ (M19) |
| /admin/settings, /security, /og-preview | ✓ | — | — | /security and /og-preview redirect to Settings ✓. Ask members to agree again confirmation ✓, Log everyone out confirmation ✓ (focus on Cancel ✓), See everyone ✗ (L), club link preview ✗ (M20). Coming-soon switch — (no confirmation, not clicked, H8) |
| /events/[slug]/consent | ✓ | — | — | Redirects to /photo-notice ✓ |

**Sideways scrolling:** a script checked every page at all three widths for elements past the viewport edge, outside a scroll container. It found none. Two admin tables scroll inside their own box at 768 (H7).

---

## 2. Findings

### Critical

None.

### High

**H1. Admins can't save a member's details if "Goes by" or Phone is empty**
- **Where:** Admin → Members → any member (tested on Bertie E2E), 1440.
- **Steps:** Type "Bert" in Goes by, leave Phone empty, then click Save changes.
- **What's wrong:** The save fails with the raw validation text "Expected string, received null" in red, and nothing is saved (the PATCH returns 400). Most members have no phone or "goes by", so most edits fail. Graham won't know what the message means.
- **Evidence:** `15-admin-member-save-fails-null.jpg`
- **Fix:** The form sends `null` for empty optional fields (`components/admin/MemberDetailsForm.js:39-41`), but the schema only accepts strings (`app/api/admin/members/[userId]/route.js:12,15`). Use `z.string().nullable().optional()`, or send `''`. Map API errors to plain words, not raw Zod messages.

**H2. "Remind" sends a reminder in one click, with no confirmation**
- **Where:** Night admin → Guest list → Remind on a row. Also Messages → "Haven't replied" → Remind.
- **Steps:** Click Remind.
- **What's wrong:** The POST to `/api/admin/rsvp-reminders/send` fires straight away. My guard blocked it, and the row showed the raw error. On a real member it would email or push them at once. The morning report says reminders now only send after a confirmation, but that's only true of the app and the Messages composer. Both lists also carry "Test site: this will notify real members."
- **Evidence:** `11a-guestlist-remind-no-confirm.jpg`
- **Fix:** Use the same `confirm()` as Remove: "Remind Bertie? He gets a notification on the app (or an email)." Fix it in `components/admin/GuestList.js:75-79` and `components/admin/NotRepliedList.js:25-35`.

**H3. Test-night sign-ups and cancellations push to every admin**
- **Where:** `createRsvp` and `cancelRsvp`.
- **What's wrong:**
  - Every Count me in and every cancellation calls `notifyAdmins`, which pushes to **all 5 admins** (`lib/rsvp.js:73-96,111-115`, `lib/adminAlerts.js:7`). `createRsvp` also posts to the Make webhook. Nothing checks `event.isTest`.
  - Each e2e run adds roughly 20 entries to every admin's notifications and phone. Leo's notifications page holds 60 items, about 57 of them e2e noise. During this review, other reviewers' test RSVPs arrived as new pushes ("Going to E2E test event (ignore): Bertie E2E is going").
  - This is also why I didn't count Leo in.
- **Evidence:** `25a-notifications-768-e2e-noise-to-admins.jpg`
- **Fix:** Skip `notifyAdmins` and `sendMakeWebhook` when `event.isTest`, or send them only to test admins.

**H4. The link preview for the latest night's photos is broken**
- **Where:** Night admin → Sharing (and `/events/2026autumn/assets`). The "When someone shares the photos" image.
- **What's wrong:** `/events/2026autumn/opengraph-image` returns **500** every time (three tries). Other nights return 200. Anyone sharing the most recent and most shared night gets no card, and the admin sees a broken image icon.
- **Likely cause:** This night's cover is a Pinstripe `f=webp` image. `fetchOgImageArrayBuffer` passes it to `ImageResponse`, and Satori only decodes PNG and JPEG (`app/events/[slug]/opengraph-image.js:54-55`). The error happens while the response is rendered, outside the `try`.
- **Evidence:** `13-assets-photos-link-preview-broken.jpg`
- **Fix:** Ask Pinstripe for `f=jpeg` for OG use, or check the content type and fall back to no cover.

**H5. The photo gallery reloads and jumps to the top whenever the window gets focus**
- **Where:** `/events/[slug]/photos`, every width.
- **Steps:** Scroll down the 79-photo gallery, switch to another app or tab, then come back.
- **What's wrong:**
  - The grid is replaced by "Loading the photos…" twice, then rebuilt. Scroll went from 2500 to 0.
  - A click made at that moment is lost. My first click on a photo at 1024 hit the loading state and opened nothing.
  - Mark, comparing photos with WhatsApp, loses his place every time he comes back.
- **Evidence:** `21c-photos-focus-reload-collapses-grid.jpg`
- **Fix:** `window.addEventListener('focus', loadPhotos)` (`app/events/[slug]/photos/EventPhotosClient.js:351`) calls `setLoading(true)` (line 304), which unmounts the grid (lines 762-763). Refresh quietly instead: keep the old grid, merge in new photos and never set `loading` on a refresh. Check for new photos (line 706) needs the same change.

**H6. The photo viewer doesn't take or trap focus, and Tab walks the page behind it**
- **Where:** Photo lightbox, 1440.
- **What's wrong:**
  - Focus stays on the tile behind the viewer. Tab moves through the hidden grid: "Photo 6, Photo 9, Photo 14…", scrolling the page under the overlay.
  - The dialog has no label.
  - On close, focus goes to `<body>`, not back to the photo.
  - The grid's DOM order is column by column, so Tab and screen readers jump from photo 1 to 6, 9, 14…
- **Fix:** Focus the close button on open, trap Tab, make the background `inert`, add `aria-label={photoLabel}` and return focus to the tile on close (`EventPhotosClient.js:137-161`). Give each tile `tabIndex` in reading order, or render rows.

**H7. Admin pages break at tablet portrait (768 wide)**
- **Where:** Every admin page at 768×1024. This is Graham on an iPad.
- **What's wrong:** The 214px sidebar stays (`components/admin/AdminShell.module.css:4`; it only collapses at ≤760px). That leaves about 480px, and:
  - **Night header:** the title breaks mid-word, "E2E TEST EVENT (IGNOR / E)". The `h1` is only 150px wide next to "Open the door list".
  - **Guest list:** the table is crushed. The "First night" pill overlaps "2 December", the special request stacks one word per line, and the handle is cut off.
  - **Member page:** three columns (sidebar, photo, form), so the inputs show "Bertie", "E2I", "Op".
  - **Members list:** the table scrolls sideways inside its box (571 vs 474px), with the App column hidden and no hint.
- **Evidence:** `24b-night-admin-768-title-breaks-midword-table-squashed.jpg`, `24g-admin-member-768-fields-crushed.jpg`, `24c-admin-members-768-table-cut.jpg`
- **Fix:**
  - Raise the AdminShell breakpoint to about 900px, so 768 gets the phone top bar.
  - Raise the member page's `.mdet` breakpoint the same way (`app/admin/members/[handle]/page.module.css:100`).
  - Stack the NightHeader button under the title when it's narrow.

**H8. The coming-soon switch closes the site in one click**
- **Where:** Admin → Settings → Coming-soon page.
- **What's wrong:** The switch calls `saveGate` directly (`components/admin/SettingsPanel.js:145`). Every visitor then sees the coming-soon page. The photography notice switch and Log everyone out both ask first, and this one is just as site-wide.
- **Note:** Not clicked; found in the code, because it would affect the other reviewers.
- **Fix:** Confirm when turning it on: "Show the coming-soon page to everyone who isn't signed in?"

### Medium

**M1. Every full page load shows the signed-out nav first**
- **What's wrong:** On a hard load the nav shows only "What's on · Photos", then Members, Chat, Admin, Organiser tools, the bell and the name pop in. The links shift each time.
- **Evidence:** `03a-e2e-night-flash-signed-out-nav.jpg` → `03b-e2e-night-loaded.jpg`
- **Fix:** Pass the server session into `SessionProvider` (`components/Providers.js:10`, from `app/layout.js`). Round 2's architect asked for the same for cost reasons, and it's still open.

**M2. Unsaved night edits are lost without a warning, and Save is out of sight**
- **What's wrong:**
  - On Night → Details, I typed in "A line under the name", then clicked the Sharing tab. My edit was gone when I came back.
  - Leaving Plan a night via "All nights" also gives no warning.
  - Save changes and Discard changes sit only at the top. While editing Places or Who can see it, Graham has to scroll back up.
- **Fix:** Track a dirty state in `NightEditor`. Warn on tab change and `beforeunload`. Make the Save/Discard row sticky at the bottom while the form is dirty.

**M3. Plan a night's placeholders look like real values**
- **What's wrong:** "Burns Night", "Haggis, whisky and a ceilidh band" and "The Lodge, 3 Hardman Square" are cream at 66% opacity. On the empty form they look filled in. The first error then says "Give the night a name of at least three letters." while the field appears to say "Burns Night".
- **Evidence:** `17a-plan-a-night-placeholder-looks-filled-error.jpg`
- **Fix:** Use "For example: Burns Night" in the hint text, not the placeholder (`components/admin/NightEditor.js:273-285`). Or drop placeholder opacity to about 0.4 and italicise it.

**M4. Form errors appear at the top, away from the field**
- **Where:** Night Details and Plan a night.
- **What's wrong:** Errors appear as one line under the intro, which pushes the whole form down. The field isn't marked or focused, and only one error shows at a time (name, then date).
- **Evidence:** `12b-night-details-error-at-top.jpg`
- **Fix:** Show each error under its field with `aria-invalid`, and focus the first invalid field.

**M5. Three different promises about what happens with no cover, on one screen**
- **The admin overview says:** "it uses the home page photo" (`app/admin/page.js:159`).
- **The Details status says:** "the home page would show a plain night-time picture" (`NightEditor.js:136`).
- **The cover panel says:** "the home page uses the last cover from the same venue" (`CoverPicker.js:183`).
- **The page itself** shows the club photo, credited "Cover: from a recent night".
- **Evidence:** `12a-night-details-cover-copy-contradicts.jpg`
- **Fix:** Pick the true rule and use one sentence everywhere.

**M6. "Check for new photos" empties the page**
- **What's wrong:** Same mechanism as H5. The grid collapses to "Loading the photos / Loading the photos…" (said twice), then comes back with no "No new photos" or "3 new" feedback.
- **Evidence:** `06e-check-new-photos-collapses-grid.jpg`

**M7. The gallery's selection bar scrolls away**
- **What's wrong:** After ticking a photo, "1 selected" and "Download 1" sit only in the top toolbar. Scroll down to choose more and they're gone. There's also no "Clear". The admin curator already has a sticky bar.
- **Wording:** The tick is "Select to save several", the bar says "Download", and the viewer says "Save photo". Use one verb.
- **Evidence:** `06b-gallery-1-selected.jpg`, `06c-gallery-selection-bar-scrolled-away.jpg`

**M8. The "Add your photos" prompt doesn't use what we already know, and Escape only half works**
- **What's wrong:**
  - The name field is empty for a signed-in member. It's only remembered in localStorage (`EventPhotosClient.js:283-286`).
  - Escape only works while the cursor is in the text field (`:738`). Once the error appears and focus is on a button, Escape does nothing.
  - The error is grey, not red.
- **Evidence:** `06d-uploader-prompt-empty-name.jpg`
- **Fix:** Prefill with "{preferred name} @{handle}" from the session. Put the Escape handler on the overlay.

**M9. Focus is dropped after inline actions**
- **What's wrong:** Count me in, Not now, Edit photo and bio, Change name and phone, the lightbox close and Keep my account all leave focus on `<body>`. A keyboard user starts again from the top.
- **Fix:** Focus the first field (or the heading) of a panel when it opens, and return focus to the trigger when it closes.

**M10. Covers appear 2–3 seconds after the page**
- **What's wrong:** The night page, the night admin header and the past-night grid show an empty navy box first (`12c-night-admin-cover-late.jpg`, `22c-past-night-768-cover-late.jpg`). Admin lists load 2048px "display" images for 120px thumbnails.
- **Fix:** Use `v=medium` or `v=thumb` sizes for thumbnails, preload the hero cover, and add a toned blur placeholder.

**M11. The account menu opens under the cover credit**
- **What's wrong:** On pages with a cover, "Cover: 2026 Autumn Event" is drawn on top of the open menu, next to "What's on".
- **Evidence:** `22a-menu-under-cover-credit-768.jpg`, `22b-menu-under-cover-credit-zoom.png`
- **Fix:** `.top` and `.credit` are both `z-index: 3`, and the credit comes later (`components/night/Cover.module.css:72-79`). Set `.top` to 4.

**M12. Website chat panels and menus**
- **Chat info:** an overlay covering the conversation, its header buttons and the composer's Send at 1440. Escape doesn't close it. "0 going" (`07b-chat-info-covers-composer.jpg`).
- **New chat:** opens on the right and blanks the middle pane, though plenty of room is free (`07d-new-chat-blank-middle.jpg`). Escape doesn't close it. After Cancel, the conversation comes back scrolled to the top.
- **Message ⋯ menu** (a `<details>`, `ChatApp.js:858`): Escape and clicking elsewhere don't close it (`07c-chat-message-menu-stays-open.jpg`). It holds only Report and Block. An admin can't remove a message from the chat itself.
- **Header:** "0 gents in this chat" above messages from Alfie and Bertie (`ChatApp.js:510`; `07a-chat-e2e-0-gents.jpg`).
- **At 768:** the room title shrinks to "E…" and "1 g…" (`23a-chat-768-title-truncated-to-E.jpg`). The list column is a fixed 350px (`ChatApp.module.css:11`); use about 280px under 1024.

**M13. The crop dialog has no title, and Escape doesn't close it**
- **What's wrong:** Profile → Replace reference photo → Adjust the crop. The dialog has no heading, the close button is a "✕" text character, the zoom slider is the browser's default blue, and focus stays behind the dialog.
- **Evidence:** `08a-crop-dialog-no-title.jpg`
- **Fix:** Add a heading ("Adjust the crop"), `aria-labelledby`, an Escape handler, and gold slider styling (`components/ProfilePhotoUploader.js:362-403`).

**M14. "Organiser tools: off" doesn't look like a switch**
- **What's wrong:** It's a red-glowing pill (`#ff4d4d`, off-brand and alarming) that looks the same when on and when off. Only the small word changes. It has no `aria-pressed`. Turning it on adds just two buttons ("Manage this night", "Sharing").
- **Fix:** Use the site's `Switch` with a gold "on" state (`components/ToggleAdminModeButton.js`).

**M15. "Say you're coming" on What's on**
- **What's wrong:** The night strip's call to action is a fourth name for the flow. The house rule is Count me in → Before you come → You're going.
- **Fix:** `app/events/page.js:62`: use "Count me in".

**M16. "Hide from the gallery" can't be undone**
- **What's wrong:** It calls `DELETE /api/admin/photos/:id` (`components/admin/PhotoCurator.js:92-105`). There's no way to unhide a photo after reload ("Hidden just now" only lasts the session). The confirmation doesn't say it's permanent.
- **Fix:** Either add "Show it again", or say "You can't undo this from here."

**M17. "Use as a cover" seems to do nothing**
- **What's wrong:** Its night picker opens about 2,000px below, under the whole grid (`PhotoCurator.js:207-225`). The sticky bar shows no change.
- **Evidence:** `16a-admin-photos-use-as-cover-nothing-visible.jpg`, `16b-admin-photos-cover-picker-far-below.jpg`
- **Fix:** Open the picker inside the sticky bar, or as a dialog.

**M18. The Send confirmation in Messages muddles who gets what**
- **What's wrong:**
  - "Send this to 134 gents? 1 gets a notification on their phone." Graham can't tell what the other 133 get.
  - The composer defaults to the **test** night with "Are you coming on Tuesday?" for a night in 2030.
  - The "Add a title and a message." error stays visible after both are filled.
- **Fix:** Use "1 gets a notification; 133 see it in their notifications on the site (email is off)". Leave test nights out of member-wide audiences.

**M19. Raw error text in admin**
- **What's wrong:** Failures show `e.message` as is: "Expected string, received null" (H1). A network failure would show "Failed to fetch".
- **Where:** Guest list rows, chat reports, the night editor and photos.
- **Fix:** Map them to plain words: "Couldn't save. Check your connection and try again."

**M20. Dead-end copy for the club's link preview**
- **What's wrong:** Sharing says "It's the club's link preview; change it in Settings". Settings only shows a thumbnail link to `/opengraph-image`, with no way to change it.
- **Fix:** Add an editor, or change the copy.

### Low

- **"and 91 more" / "and 35 more"** tiles look like avatars but do nothing. Link them to /members?show=met, or open the guest list.
- **"Tap one to see their profile"** and **"Tap a name as each gent arrives"** on a laptop. Use "Choose".
- **/events at 1024×768:** the "next night is on its way" hero fills the screen, and the night list starts below the fold (`20b-events-1024.jpg`). "Later this season" heads a night in 2030, and "Each gets its cover once it's announced" sits next to a night that already has one.
- **Count me in** shows a frame where the whole hero is blank while it scrolls to Before you come (`04a-countmein-blank-hero-frame.jpg`).
- **Members:** "135 members" in the heading, but "60 of 134 shown" at the foot. Search does a full reload with no "Searching…" (about 2 seconds).
- **Report dialog:** the "Choose what's wrong." error is grey under the buttons, not red next to the options.
- **Delete your account:** the same sentence three times (the row, the panel, "Delete your account? This can't be undone.").
- **Profile:** "Show my full name to members" sits under "Private details: Only the organisers see these".
- **Admin member page:** the avatar circle shows "N" because it takes the initial of "No avatar yet" (`app/admin/members/[handle]/page.js:114`). "Agreed to the house rules" is a third name for the guidelines.
- **Admin members table:** the header isn't sticky over 176 rows. Dates mix "30 November" with "Agreed 30 November 2026". `@noinsta_…` placeholder handles are shown. "Waiting for app access" shows "Nobody here. Showing 0 of 176".
- **Settings → App access:** "See everyone" goes to the *waiting* filter, which is empty, not to the 6 approved.
- **Admin nights search:** "Coming up 0: No nights match 'cockatoo'" shows above a matching past night. Hide empty sections when searching.
- **Add profiles panel** opens above the heading and pushes the whole page down about 160px; focus isn't moved into it (`14a-admin-members-add-profiles-pushes-page.jpg`).
- **Admin photos:** the night list is cut mid-row with no scroll hint, so the e2e night is hidden. Under "Featured", the bar still offers "Feature it" for a photo selected under "All". Uploader credits are cut off on every tile.
- **Plan a night** accepts a date in the past (2020) without a warning.
- **Guest list:** "Test site: this will notify real members." appears above a list holding only a test member.
- **Focus rings:** the admin wordmark, "Back to the site" and night title links use the browser's default blue ring. The site's elsewhere is gold.
- **Hidden "Search" buttons** (`SearchField_srOnly`) are Tab stops with nothing visible (members, admin nights, admin members).
- **No skip-to-content link** in the site nav.
- **Page titles:** night admin is just "Night | Manchester Gents admin" and the member page is "Member | …". Include the name.

---

## 3. Summary

The laptop layouts are mostly calm, on brand and free of sideways scrolling. Confirmations are good and consistent: focus lands on Cancel, Escape works, and the copy is clear. Nothing I changed was left changed.

The problems sit in a few places:

- **Admin actions that fail or fire too easily:**
  - Member details can't be saved (H1).
  - Remind sends in one click (H2).
  - The coming-soon switch has no confirmation (H8).
  - Test-night RSVPs push to every admin (H3).
  - The newest night's photo link preview returns 500 (H4).
- **The photo gallery's refresh model:** a window-focus reload throws members back to the top (H5). The lightbox isn't keyboard-safe (H6).
- **The admin at tablet portrait:** the sidebar never collapses, so titles break mid-word and forms become unusable (H7).
- **Organiser forms:** Graham can lose work without a warning (M2), the placeholders look like values (M3), and errors sit away from the fields (M4).

Fix those five areas first; the rest is polish and copy.
