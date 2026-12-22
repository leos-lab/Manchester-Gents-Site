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

---

## 4. Recheck after the fixes (commit a826b6e, 2 December 2026)

I rechecked every finding on dev in a new built-in browser tab of my own, signed in as Leo, at 1440×900, 1024×768 and 768×1024. The rules were the same as the first pass. Before each send or delete button I blocked writes in the tab, opened the confirmation and cancelled it.

**Screenshots:** `/Volumes/claude/claude-501/-Users-leoleung--claude-spares-spare-ANNAy0/1d079569-6a51-460f-a809-20d58fadf0a0/scratchpad/review3/web-desktop/recheck/` (`r01`–`r36`).

**Changes made and undone:**
1. **Leo on the e2e night:** H3 is fixed, so it was now safe to test the whole flow. I counted Leo in (Count me in → Before you come → You're going), then pressed Give your place back → Give it back. He is off the list, and no admin notification was created.
2. **Alfie E2E:** added to the e2e night's guest list, Remind opened and cancelled, then removed (confirmed).
3. **Bertie E2E:** saved "Goes by = Bert", then cleared it and saved again. The field is empty again. One more save failed on purpose, because I blocked the network to check the error wording.
4. **Nothing else:** no message, reminder, report or settings change went out. No night was created; I checked the search afterwards.

**Other reviewers were working at the same time.** During this pass someone else counted Bertie in to the e2e night (the guest list showed "1 going", not from me). The 12.49am report notifications came from their test runs too.

### Status of each finding

| ID | Status | Evidence |
|---|---|---|
| H1 Member save with empty fields | **Fixed** | "Goes by = Bert" saved ("Saved.") with Phone empty. Clearing it saved too (`r14`). |
| H2 Remind with no confirmation | **Fixed** | Both the guest list ("Remind Alfie? …a notification if he has the app, otherwise an email") and Messages → Haven't replied ("Remind Archie E2E?") ask first. Focus starts on Cancel. Nothing was sent (`r15`). |
| H3 Test nights alert every admin | **Partly** | Counting Leo in and giving the place back on the test night created no admin notification. But reports from e2e runs still notify every admin: "Message reported: E2E test report" and "New report…" at 12.49am, after the deploy. `app/api/v1/reports/route.js:47` doesn't check for test nights or test members. |
| H4 Night photos card returns 500 | **Partly** | `/events/2026autumn/opengraph-image` now returns 200. But the card has **no cover photo**: a plain navy card of 118 KB, the same size as nights with no cover. The 2026 Spring card has its PNG cover (1 MB). The `f=jpeg` request evidently still doesn't get a JPEG, so the cover is dropped. Sharing still says "Its background is the night's cover" (`r27`). |
| H5 Gallery jumps to top on window focus | **Fixed** | A focus or visibility event at scroll 2500 left the grid in place and the scroll at 2500. |
| H6 Viewer focus | **Fixed** | Focus goes to "Close the photo", Tab stays inside the viewer, and the dialog is labelled "Photo 1 of 79". On close, focus returns to the tile. Tile order now reads left to right (1, 2, 3, 4, 5, 6…) (`r06`). |
| H7 Admin at 768 | **Fixed** | 768 now gets the phone layout with a bottom bar (Overview, On the door, Chat, More). The night title fits, the guest list becomes cards, the member form fields are full width, and the members table becomes cards. Nothing scrolls sideways (`r16`–`r18`). |
| H8 Coming-soon switch | **Fixed** | Asks "Show the coming-soon page?" with a clear explanation. Escape cancels it and nothing is sent (`r28`). |
| M1 Signed-out nav flash | **Fixed** | The server HTML already has Members, Chat, Admin, Organiser tools and "Leo, open your menu" (`r01`). |
| M2 Unsaved changes lost | **Fixed** | A sticky "You have changes that aren't saved yet" bar with Discard and Save. "Leave without saving?" appears on a tab change, a sidebar link and All nights, on both Details and Plan a night (`r24`, `r26`). |
| M3 Placeholders look like values | **Fixed** | The examples are now in hints ("For example, Burns Night."), and the fields are empty (`r23`). |
| M4 Errors away from the field | **Fixed** | The error shows under Name, the field is marked invalid and focused, and the bar says "Some details need a look. They're marked above." (`r25`). |
| M5 Three cover promises | **Partly** | The night's Details tab, the overview and the cover panel all say "it uses the club's home page photo". **Plan a night** says something else: "uses its first featured photo, or a plain night-time picture if none is featured" (`r32`). |
| M6 Check for new photos empties the page | **Fixed** | The grid stays and shows "No new photos yet." |
| M7 Selection bar scrolls away | **Fixed** | A sticky "1 selected · Clear · Save 1" bar. The tick hint is "To save several, point at a photo and tick its circle." (`r07`). |
| M8 Upload prompt | **Fixed** | Prefilled with the member's name and handle, and Escape closes it from any control (`r08`). |
| M9 Focus dropped after inline actions | **Partly** | Fixed for Count me in (focus goes to "Before you come"), You're going, Edit photo and bio, the reference photo editor and Keep my account. Still dropped to `<body>` after: Give your place back (the inline confirmation), Give it back, closing the upload prompt, and closing the crop dialog. |
| M10 Covers appear late | **Partly** | Hero images are now `fetchpriority=high`, eager and right-sized (`v=medium`). On a cold load at 768, the past night's hero was still empty navy 2 seconds after loading (`r20`). The admin photos list thumbnails for DEV Test and 2026 Autumn were still blank at 2 seconds. |
| M11 Menu under the cover credit | **Fixed** | The menu is above the credit (`r19`). |
| M12 Chat panels and menus | **Partly** | Fixed at 1440: Info is a side column, Escape closes it, and focus returns to Info (`r09`). The ⋯ menu closes on Escape and on a click outside, and admins have "Remove this message", with a confirmation (`r10`). New message opens in the middle pane, Escape closes it, and the conversation keeps its place (`r11`). The header says "Everyone going to this night", and the 768 title no longer truncates (`r21`). **But** Info is broken at 1024 and 768: see N1. |
| M13 Crop dialog | **Fixed** | It has the title "Adjust the crop" and a hint, a labelled close button, a gold slider, and Escape works. Focus isn't returned on close (M9) (`r12`). |
| M14 Organiser tools toggle | **Fixed** | Now a real `role="switch"` with a track. The red glow is gone. |
| M15 "Say you're coming" | **Fixed** | Now "Count me in". |
| M16 Hide can't be undone | **Fixed** (copy) | The confirmation says "You can't undo this from here: … only the photo server can bring it back." |
| M17 Use as a cover does nothing visible | **Fixed** | The night picker opens inside the sticky selection bar (`r30`). |
| M18 Messages copy and defaults | **Fixed** | Defaults to "No night: general news". The test night is labelled "(test night)", and "haven't replied" is disabled for it ("Not for a test night: it would reach every member"). The confirmation says "1 gets a notification on his phone; 134 without the app see it in their notifications on the site (email is off)…". The stale error clears (`r29`). |
| M19 Raw errors | **Fixed** | A network failure on the member save reads "Couldn't reach the site. Check your connection and try again." |
| M20 Club link preview dead end | **Fixed** | Settings and Sharing now say the club card is the same everywhere, "so there's nothing to change here". |

### Low items

**Fixed:**
- "and 91 more" goes to `/members?show=met`, and "and 35 more" goes to `#guest-list`.
- "Choose one" replaces "Tap one", and the door no longer says "Tap a name".
- Members says "134 other members", and search filters as you type.
- The delete account copy is no longer repeated.
- Profile has its own "Your name on the site" section.
- The admin member avatar shows "B", and "house rules" is now "community guidelines".
- "See who's approved" goes to a new "Approved for the app" filter.
- Admin nights search hides empty sections.
- Plan a night warns about a past date ("That date has passed. Save it anyway…").
- Under "Featured", the photo bar clears its stale selection.
- Uploader credits are cut off neatly with an ellipsis.
- The photos night list fades at the bottom.
- Placeholder `@noinsta_…` handles are hidden.
- Page titles include the night or member name.
- Focus rings are gold everywhere I tabbed.
- The invisible "Search" Tab stops are gone.
- A skip link ("Skip to the page") is added.

**Partly or still open:**
- **Count me in:** still shows a frame with a blank hero while it scrolls (`r02`).
- **/events at 1024:** the hero still fills the first screen (`r36`).
- **Guest list:** "Test site: this will notify real members." still shows above a list holding only test members.
- **Admin members:** the table header still isn't sticky. Dates still mix "1 December" with "Agreed 1 December 2026". The Add profiles panel now takes focus, but still pushes the page down about 300px (`r31`).

### New problems found in the recheck

**Medium**

**N1. Chat info at tablet and small-laptop widths**
- **At 768:** Info becomes a side column, which crushes the conversation to a strip about 35px wide. Only avatars show; the messages and composer can't be used (`r22`).
- **At 1024:** Info overlays the conversation and covers the composer's Send button again, the same as the old M12 at 1440 (`r34`).
- **Fix:** Below about 1100px, show Info in place of the conversation (with a Back control) or as a full-height sheet, never as a third column.

**N2. The night photos share card has lost its photo**
- See H4. It no longer errors, but the newest night now shares as a plain card while the copy promises the cover.
- **Fix:** Make sure Pinstripe really returns JPEG for `f=jpeg`, check the bytes in a unit test against a real Pinstripe URL, or convert WebP server-side.

**Low**

- **N3. "Published, and 0 are going"** in the night Details status, a count sentence the house style avoids. Use "Published. No one has said they're coming yet."
- **N4. "Open the event chat"** and **"You're in the event chat"** on You're going. The house word is "night": "Open the night's chat".
- **N5. Give your place back:** the inline confirmation moves the page about 45px. Afterwards the panel heading reads "YOUR PLACE IS GIVEN BACK." in gold Thelorin. It's fine as a big sentence, but it's grammatically awkward. Try "You've given your place back."
- **N6. The admin "Remove this message?" confirmation** has no body text. It doesn't say whose message, or that it's deleted for everyone in the chat.
- **N7. Chat list filters wrap** at 1024 and 768: "Archived 12" drops to its own line, because the list column is narrower now (`r33`).
- **N8. Chat info for the community chat:** the title is "Community", but the room is "Community chat" everywhere else, and the avatar shows the initials "CO".
- **N9. Messages with a test night chosen** still allow "Every member" (135 real members) with the test night attached as the subject. Consider disabling member-wide audiences for test nights too, as was done for "haven't replied".

**Recheck summary:** of the 8 high findings, 6 are fixed and 2 are partly fixed (H3 reports from test runs still alert every admin; H4 no longer errors but the card has no cover). Of the 20 medium findings, 16 are fixed and 4 are partly fixed (M5, M9, M10, M12). Most low items are fixed. The fixes brought in one clear regression, Chat info at 1024 and 768 (N1), plus a few copy and layout nits.

---

## 5. Recheck 2 (commits 1c96a9c, a72165b, 8682153; 2 December 2026)

I rechecked everything that section 4 left partly fixed or open, plus N1–N9. I used a new built-in browser tab of my own, signed in as Leo, at 1440×900, 1024×768 and 768×1024. The rules were the same as before.

**Screenshots:** `/Volumes/claude/claude-501/-Users-leoleung--claude-spares-spare-ANNAy0/1d079569-6a51-460f-a809-20d58fadf0a0/scratchpad/review3/web-desktop/recheck2/` (`s01`–`s12`).

**Starting state:** this pass started after a usage-limit stop. Nothing of mine was left half-done: Leo wasn't on the e2e night, the guest list held no test member of mine, and Bertie's "Goes by" was empty.

**Changes made and undone:**
1. **Admin test member (Archie E2E):** added to the e2e night's guest list, ticked on the door, unticked (back to "0 of 2 here"), then removed (confirmed).
2. **Leo on the e2e night:** counted in (Count me in → You're going), then Give your place back → Give it back. He is off the list.
3. **Nothing else:** no message, reminder, report or deletion was sent. Every confirmation was opened and cancelled with writes blocked.

**Other reviewers:** Bertie E2E was on the e2e night throughout. That was another reviewer's sign-up; I left it alone.

### Status

| ID | Status | Evidence |
|---|---|---|
| **N1** Chat info at 768 and 1024 | **Fixed** | At 768 and 1024, Info now *replaces* the conversation, with "Back to the chat" (`s02`, `s04`). Escape closes it, returns focus to Info, and keeps the conversation's scroll position (`s03`). At 1440 it is still a side column next to a full-width conversation (`s05`). Small leftover: after clicking "Back to the chat", focus lands on `<body>`, not on Info (Escape does return it to Info). |
| N2 / H4 Share card without its cover | **Fixed** | `/events/2026autumn/opengraph-image` is now a 1.2 MB PNG with the featured gallery photo behind the title, and it shows in Sharing (`s06`). Nights with no photos or no featured photo still get the plain card (2026 Summer, Winter). Drawing the autumn card takes about 2 seconds. |
| H3 Test-run reports alert every admin | **Partly** | Reports about a photo or group chat on a test night no longer push. Two of the e2e reports still alert every admin: <br>• `e2e/hardening.e2e.test.mjs:119` reports **member** B, with no `eventId`. `app/api/v1/reports/route.js` only skips test *nights*, not test *members*. <br>• Chat **message** reports go through the chat server (`chat-server/src/hub.js:424-446`), which has no test check. That chat server isn't deployed yet anyway. <br>No new e2e report reached Leo's notifications during this pass, so this comes from reading the code, not from a live push. |
| M5 Cover sentences | **Fixed** | Plan a night, Details, the cover panel and the overview all say "Until you choose one, it uses the club's home page photo." (`s12`). |
| M9 Focus after inline actions | **Fixed** (one small gap) | Fixed: Give your place back (focus to Keep my place), Give it back (to "You've given your place back."), and the upload prompt's Cancel and Escape (to Add your photos). The crop dialog's Cancel returns focus to the "Choose a different photo" file input, not to "Adjust the crop". That's acceptable, but pressing Enter there opens the file picker. |
| M10 Covers appear late | **Fixed** | At 768 the 2026 Spring and Autumn heroes were showing in the first screenshot after navigating (`s10`). The admin photos list thumbnails show too. |
| M12 Chat (remaining parts) | **Fixed** | Covered by N1. |
| L Count me in blank hero frame | **Still open** | The first frame after Count me in still shows an empty hero while the page scrolls to Before you come (`s09`). |
| L /events at 1024 | **Fixed** | The hero is shorter, and the night strip is in the first screen (`s11`). |
| L "Test site: this will notify real members." | **Still open** | Shown above a guest list holding only Bertie E2E and Archie E2E. `GuestList.js:163` shows it whenever anyone is confirmed, whether or not they're a test member. |
| L Admin members: sticky header, dates, Add profiles panel | **Fixed** | The header row stays at the top while scrolling 176 rows (`s08`). Dates are consistent ("1 December", "Agreed 1 December"). Add profiles is a dialog that takes focus and closes on Escape, with focus back on its button, and nothing shifts (`s07`). |
| N3 "Published, and N are going" | **Still open** | Details still reads "Published, and 1 is going." |
| N4 "event chat" | **Fixed** | "Open the night's chat", "You're in the night's chat". |
| N5 Give your place back | **Fixed** | No scroll jump. The heading is now "You've given your place back." |
| N6 Admin remove-message confirmation | **Fixed** | "Remove Alfie E2E's message? It's taken out of E2E test event (ignore) for everyone in the chat, and can't be put back.", followed by the message text, then Cancel and Remove it. Cancelled. |
| N7 Chat filter chips wrap | **Fixed** | Active, Unread and Archived 12 sit on one line at 768 and 1024 (`s01`). |
| N8 Community chat info | **Fixed** | The title is "Community chat", with the club logo as the picture. |
| N9 "Every member" with a test night | **Fixed** | With the test night chosen, "Every member" is disabled ("Not with a test night chosen: choose "No night" for club news"), and so is "haven't replied". "Everyone going" is the default. |

### New problems found in this pass

All low:

- **R1. Messages with the test night chosen** still lists the "Haven't replied to E2E test event (ignore)" table, with a **Remind** link for each of 134 real members. Each one asks before sending, but that table should be hidden for test nights, like the audience option above it.
- **R2. The door list** heading now says "Tick a name as each gent arrives", but each ticked row still says "Arrived. Tap to undo."
- **R3. While the "Give your place back?" confirmation is open**, the original "Give your place back" button stays visible under "Keep my place" and "Give it back". Hide it while the question is showing.

### Summary

Almost everything from section 4 is now fixed:
- N1, the chat info regression, is properly fixed at 768 and 1024, and 1440 is unchanged.
- Share cards have their photo back.
- Focus handling, cover loading and the admin members table are fixed.
- The copy is consistent.

**Still open:**
- H3 for member reports and chat-message reports from test runs (in the code).
- The blank hero frame after Count me in.
- The guest list's test-site line showing for test members only.
- "Published, and 1 is going."
- Three new small items: R1–R3.

My tab was reset to desktop and closed.
