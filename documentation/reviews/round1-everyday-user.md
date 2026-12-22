# Round 1: the everyday-user review

Date: 1 December 2026, about 00:10–00:30. Dev only (dev.manchestergents.com, app `com.manchestergents.app.dev` pointing at dev). Nothing on prod was touched and no code was edited.

How it was done:
- **Website:** headless Chrome at 1280 px and 390 px, signed out (fresh profile), as test member Alfie and as test admin Archie. Screenshots came from `scripts/review-shots.mjs` and a small driver that clicks through forms without submitting them.
- **App:** iOS simulator. "MG Review Duo 3" (CEF71C43…) was used for the newcomer and member tasks, on its tall, narrow screen where the tabs sit in an icon-only rail on the right. Partway through, the coordinator moved me to "iPhone Duo" (30FE1C2A…) for the organiser tasks. That screen is wider and its bottom tab bar has words.
- **Personas:**
  - **Jake, 19**: a student who skims and taps the first yellow thing.
  - **Mark, 45**: not confident with apps and reads every word.
  - **Graham, 60**: wears reading glasses, taps a bit off-target and is put off by jargon and icons without words.

Screenshots: `/Volumes/claude/claude-501/-Users-leoleung--claude-spares-spare-ANNAy0/1d079569-6a51-460f-a809-20d58fadf0a0/scratchpad/review/user/`, with `web/guest`, `web/member` and `web/admin` (JPG, plus a `.txt` of each page's visible text) and `app/` (PNG). Paths below are relative to that folder.

**Dev data caveat:** the only upcoming night on dev is "E2E test event (ignore)" at "Nowhere" in 2030, so the "next night" tasks were judged on that event. A real night has a real venue but, judging by the night editor, the same fields, so the missing price and dress code below would still be missing.

---

## The three biggest stumbling blocks

1. **Nobody tells a newcomer what it costs, what to wear or who the club is for.** The home page and the night page say "Dress sharp" and "from seven" and stop there. There is no price (or "free"), no dress code, no end time and no "who's this for". Mark found out at step 3 of joining, from the community terms ("intimate interactions or sharing explicit content", "kink shaming", "homophobia"), that this is probably a gay men's social. That is a fine thing to be, but it shouldn't come as a surprise inside a form. The site also says "Monthly nights out" while the past nights are seasonal (Winter, Spring, Summer, Autumn).
2. **The app hides things behind icons and gestures.**
   - On the narrow Duo screen the tabs are five icons with no words, and the top-right button does a different job on every screen. Graham pressed "back" on the Chats list and opened "New message" instead.
   - Report and block only appear if you long-press a message.
   - Save, share, "+" (add photos) and the pen (new chat) are icons with no words.
   - The event chat on that screen showed every message blurred and unreadable (`app/07-event-chat-blurred-messages.png`).
3. **The same thing has different names and rules in different places.**
   - Joining is 4 steps on the website and 5 in the app.
   - Booking a place:
     - the website takes 3 steps (promises, special requests, book), with "Count me in" as both the button and the box heading;
     - the app takes 2 sheets ("Before you RSVP", "A note for the hosts"), and its buttons go "Count me in", then "Confirm my spot", then "Reserve my spot".
   - "Show my real name" is explained three different ways.
   - "Delete your account" says it removes your messages, and the next screen says your messages stay.
   - The app has no "Change password" at all; the website does.

---

## Persona 1: Jake, 19, newcomer on his phone (website then app)

### Task: what is this, and is it for me? Result: partly

- The home page leads with the countdown ("1127 days until the E2E test event (ignore).") and a photo wall. "How an evening goes" is underneath and reads well ("Unscripted", "Familiar faces", "Optional nightcaps"). `web/guest/guest__390.jpg`
- Stopped to think:
  - Nothing says who it's for: men? gay men? any age? Instagram people only?
  - "Meet the people you know from Instagram" made Jake think he needs to be on Instagram already.
  - The app's welcome screen has only a tagline ("Suited socials, good drinks, easy conversation.") and two buttons. You can't look around before joining. `app/01-welcome.png`

### Task: find the next night (when, where, what to wear, how much). Result: partly

- When and where: yes, from "See the night".
- What to wear: only "Dress sharp" on the home page. The night page doesn't mention it.
- How much: not mentioned anywhere. Jake assumed there's a catch.
- End time: missing on the public page. The member page shows "12am The night wraps up" only for past nights.
- The night page has two "Count me in" (the button, and the heading of the box under it). `web/guest/guest_events_latest_390.jpg`

### Task: join in the app. Result: stopped at the reference photo, as instructed

- There is no "Step 1 of 5". There are only five thin bars, which Jake didn't read as a progress indicator. `app/02-join-about-you.png`
- He pressed Continue with empty fields: the red errors were clear. But **after he filled every field, every red error was still on screen** ("Please provide your first name." next to "Test"). He thought the app was broken. `app/03-join-stale-errors-after-filling.png`
- The keyboard covers the field being typed in. `app/03b-join-keyboard-covers-field.png`
- No password rule shows until you fail it, and there's no "show password".
- "Staying in touch": the "I'm on Instagram" switch is on by default. Fine.
- "Reference photo" is required, with no way to skip. The text says "a question about a photo or a review", and Jake asked: "a review of what? Am I being reviewed?" `app/05-join-reference-photo-required.png`

---

## Persona 2: Mark, 45, newcomer on a laptop (website)

### Task: join on the website. Result: understood every step; stopped before "Create account"

Step 1, "About you" (`web/join-1-empty-continue_390.jpg`):
- "Can other members see your first name? Yes, show it / No, use another name": Mark read it as "will my *last* name be public?", and nothing answers that. The app says the opposite: "Members see your first and last name."
- "I don't have Instagram" replaces the Instagram box with **"Best way to reach you: A phone number, email or another way"**, directly above the Email and Phone fields. Mark asked why he had to give his email twice. `web/join-1b-no-instagram_390.jpg`

Step 2, "Photos":
- The reference-photo control is the browser's raw grey "Choose File / No file chosen" button. It's small, off-brand and easy to miss. `web/join-2b-photos-continue-empty_390.jpg`
- Why a reference photo? The explanation is there, but it's vague ("a question about a photo or a review"). The admin side states the real reason: "it's how we find him in the photos". Members should be told that too.
- "Your public photo: Use my reference photo / Upload a different photo / Not now" is clear.

Step 3, "Community terms" (`web/join-3-terms-preview_390.jpg`):
- Five ticks. The wording is legal-ish but readable.
- "Respect for privacy … All guests will have stated their photo preferences in this form." But the form no longer asks for photo preferences, so this sentence is now false.

Step 4, "Photography notice" (`web/join-4-photo-notice-preview_390.jpg`):
- Is the notice clear? Mostly: photos will be taken, they may be used for promotion, and you can say no to close-ups.
- The only choice is to agree or leave. Mark wanted a "no close-ups please" box, but you have to tell someone on the night.
- The small grey line "You can read the notice again any time from your profile." is hard to read.

Signing in with a wrong account: "We couldn't find an account with that email or Instagram username." is a clear message.

Arriving at Photos while signed out leads to "Good to see you again.", which feels odd on a first visit.

### Task: get the app (`web/guest/guest_get_the_app_1280.txt`). Result: understood after re-reading

The page is long and uses tester jargon: "TestFlight", "Google Play testing", "Ask to join the test", "It's a test copy". Most of it is dev-only text, but the real page will need the same plain-English pass.

---

## Persona 3: Alfie, a member (website and app)

### RSVP to the test night. Result: yes on both

- **Website:** 3 steps (`web/member/member_events_e2e_test_event_390.jpg`).
  - Step 1 re-shows all five promises (already "Agreed") and the photography notice, with "Last updated 30 November 2026 at 21:34." That's a wall of text to scroll past every time you book.
  - Step 2: "Special requests (optional)", and the **Continue button comes before Back**.
  - Step 3: "Count me in" again.
  - Afterwards: "You're on the guest list", with "Open the event chat" and "Add to calendar". Good.
- **App:**
  - "Count me in" opens a sheet titled **"Before you RSVP"**, the only place the word RSVP appears for members. `app/10-before-you-rsvp.png`
  - Its button is "Confirm my spot", then "A note for the hosts … or that you're bringing a friend". Mark asked whether he can bring a friend; nothing else says so. Then the button is "Reserve my spot". `app/11-note-for-hosts-reserve-my-spot.png`
  - The app never shows the photography notice when you book, though the website does.

### Find who's going. Result: yes

"Who's coming" on the night page, and "Chat info" in the chat. The avatar plus "1 going" on Home has no label of its own. `app/07b-chat-info.png`

### Open the night's chat and say hello. Result: sent, but couldn't read the chat in the app

- **App:** on MG Review Duo 3 every message in the event chat was **heavily blurred**. Only the strip under the title was sharp, as if the header blur covered the whole list. The sent message only showed up in the Chats list. `app/07-event-chat-blurred-messages.png`. Please check this on a real phone. The one-to-one chat with Bertie was readable, but its see-through header lets the title "Bertie E2E" overlap the messages. `app/16-dm-header-overlaps-messages.png`
- **Website:** worked. The empty chat page says "start a new one with the pen", and the pen is an icon with no words.

### Change your mind and give your place back. Result: yes, but you have to hunt for it

- **App:**
  - Home shows no way to cancel.
  - The Profile tab says "Can't make it? Give your place back on the night's page."
  - On the night's page, "Give your place back" is the second button in a box near the bottom. `app/08-event-give-place-back-buried.png`
  - The dialog is excellent: "Someone on the waiting list can have it. You'll also leave the night's chat." with "Keep my place / Give it back". `app/09-give-place-back-dialog.png`
- **Website:** the confirmation sits inside the box. It doesn't mention that you'll leave the chat.

### Find last month's photos and save one. Result: app failed, website worked

- **App:**
  - Events, then a past night opens straight onto the gallery. Fine.
  - The header says "79 photos" but the viewer says "1 of 60". `app/13-photo-viewer-icon-only-buttons.png`
  - Save and share are two round icons with no words. Graham wasn't sure which one saves.
  - When photo access is refused, the app says "Couldn't save – Allow photo library access in Settings to save photos." with only "OK", and no button that opens Settings. `app/14-couldnt-save-no-settings-button.png`
  - The gallery screen hides the tab bar.
- **Website:**
  - The viewer has a small round download icon with no word.
  - The date under the photo, "31/10/2026 | 20:56", isn't the night's date (24 Oct), which is confusing.
  - Screen readers hear "Open 856660297_1743472621114166_…_n.jpg" for each photo.

### Find a member you met and message them. Result: only if you know their name

- **App:** Chats, then the pen icon, then "New message", which starts empty with only a search box ("Search by name or @instagram"). Typing "Bertie" found him straight away (`app/18-new-message-opened-by-mistake.png`).
  - "Gents you've met" is empty until you've been to a night.
  - The sheet has no Cancel or close button, only the drag bar.
- **Website:** the Members page reads "Come to a night and the gents you meet get a gold dot here." People don't know what a "gold dot" means. One member's display name is "Daddy".

### Update bio and photo. Result: yes (reverted afterwards)

- "Edit your bio" opens "Edit profile" with the name, switch, preferred name and bio. The **Save button is only at the very bottom** of a long sheet, and there's no "Saved" message afterwards. `app/21-edit-profile-save-at-bottom.png`
- Third wording of the name switch: "Members see your preferred name, or your first and last name. Off: they only see your preferred name." `app/20-edit-profile-name-toggle-wording.png`
- The reference photo is shown as an empty box labelled "Change", while the website says "Not added".
- "Add a photo" sits under the avatar. Found it.

### Find notifications. Result: yes

It's the bell, which has no word. The screen has "New" and "Read" filters. "Read" was selected while empty, and Graham took it as an instruction to read something. There are no notification settings. `app/22-notifications-new-read.png`

### Change password (cancel before finishing). Result: app failed, website worked

- **App:** there is no "Change password" anywhere. "Your account" has only "Sign out" and "Delete your account". `app/23-your-account-no-change-password.png`
- **Website:** "Change password" opens an inline form ("Current password / New password / Type it again / Change password / Cancel"). Clear.

### Find how to delete your account (not done). Result: yes

- "Leaving the club? **Delete your account**. This removes your profile and your messages, and it can't be undone."
- The app sheet then says "Messages you've sent stay in chats without your name." That contradicts the line before it. The sheet also has no Cancel button. `app/24-delete-account-sheet.png`
- The website says the same as the app, with "Keep my account / Delete my account".

### Report a message or block someone. Result: only by accident

Long-pressing a message gives "Copy / View Bertie E2E / Report message / Block Bertie E2E / Cancel". Nothing on screen hints at it, and Graham would never find it. `app/17-long-press-report-block.png`

### Sign out and back in. Result: yes

- Sign out asks "Sign out?" with "Cancel / Sign out". Good.
- The sign-in screen has no visible labels once you type. It says "Email or Instagram handle" where the website says "Instagram username", and has no "show password".
- When the keyboard opened, the page moved, and Graham's username went into the password box. The error said "Enter your email or Instagram handle and password." `app/26-sign-in-typed-into-wrong-box.png`

---

## Persona 4: Graham, 60, as an organiser (app on iPhone Duo, and admin website)

### Find who's coming to the next night. Result: yes

- **App:** the Admin tab opens with stat cards and "Upcoming events". The event row shows a bare "1" with a chevron, with no "going". The event page has "Going · 1". `app/29-admin-home.png`, `app/30-admin-event.png`
- On the narrow screen the Admin tab is a **shield icon** with no word. `app/27-admin-rail-unlabelled.png`

### Tick someone off at the door, then undo. Result: yes, the best screen in the app

"Door list" shows "0 of 1 here". Tapping Alfie gives a green tick with the time ("1 of 1 here"), and tapping again undoes it. The hint "Tap someone as they arrive; tap again to undo. Hold to see their details." is clear. `app/31-door-list-ticked.png`

### Send a reminder. Result: found it but **didn't send** (see below)

- **Website:** Overview, "Send reminders", then "Messages". The layout is good, with a phone preview (`web/admin/admin_admin_messages_1280.jpg`).
  - The counts disagree: "Send to 133 gents" next to "129 members. No reminders sent yet."
  - Jargon: "This is the RSVP reminder." In the app: "Push to all members…", "RSVP reminders", "Who hasn't RSVPed".
  - **Risk:** the dev database holds the real member list, so pressing "Send to 133 gents" on dev would notify real people. A test-site warning is needed on this button.

### Deal with a reported message. Result: clear, but no action taken

- **Website:** "Chat reports" shows the message in context, "Reported by Alfie, yesterday.", and the options "Remove message / Remove and ban Bertie from chat / Dismiss". The text explaining what a ban does is good.
- The "Dealt with" list shows ten identical "Removed Bertie's message…" lines from the automated tests.
- I left the open report alone so the e2e tests still have it.

### Approve someone waiting for app access. Result: nobody to approve

- Members has a filter, "Waiting for app access", which said "Nobody here." Graham wouldn't know to look there. The Overview's "Needs you" list should include waiting requests.
- On a member's page: "Alfie has app access… Remove Alfie's access", and the typo "Members can see Alfie first name" (should be "Alfie's").

### Choose a cover photo for a night. Result: dead end for this night

- Overview, "Choose a cover", then the Details tab: "This night (0) / At this venue (0) / Promo (0)". There's nothing to choose. The note explains the home page will use a placeholder. That's clear, but an organiser setting up a new venue can only "Upload them on the Sharing tab", which is a different tab with a different name.
- The app has both "Cover photo" and "Photos – Feature photos, choose the cover, hide photos" on the same screen, plus "Event assets" and "Share card", which turn out to be the same idea.
- The admin website calls the same thing "Sharing".
- "Unpublish" sits right next to "Edit details" and is easy to hit by mistake.

---

## Accessibility and readability flags

- **Icons without words:**
  - the app's tab rail on the narrow Duo screen (the wider screen has labels);
  - bell (notifications);
  - pen (new chat);
  - "+" (add photos);
  - save and share in the photo viewer;
  - the refresh icon on the website's photos page;
  - the download icon on the website.
- **Hidden gestures:** long-press to report or block; "Hold to see their details" on the door list (this one is at least written down).
- **Low contrast / small text:** grey helper text on navy (for example "Optional unless you hide your real name.", "You can read the notice again any time from your profile.", "Tap a guest to view or remove them."); the photographer credit on the light photo background; the pink "Delete your account" link inside grey text.
- **Small targets:** the website's "Choose File" button; the round icon buttons (about 34–40 px).
- **Jargon:** RSVP, "Before you RSVP", "Who hasn't RSVPed", push, TestFlight, "Event assets", "Share card", "Workspaces", placeholder / "Add placeholder profiles", "Admin mode: Off" (website header), "gold dot", "Instagram handle" vs "Instagram username", "the social" vs "the night".
- **Unclear errors:** stale red errors in the app's join form; "Couldn't save" with no route to Settings.

---

## Prioritised fixes (with suggested wording)

| # | Fix | Suggested on-screen wording |
|---|---|---|
| 1 | Add the basics to the night page and the home "How an evening goes": price, dress code, end time, and who the club is for. Match the frequency to reality (monthly or seasonal). | "**What to wear:** a suit or smart tailoring, tie optional." · "**Cost:** free – you buy your own drinks." · "7pm till about midnight." · "A social club for gay, bi and queer men who like dressing up." (owner to confirm the words) |
| 2 | Fix the blurred event chat in the app (and the see-through header overlapping one-to-one chats). | – |
| 3 | Clear each red error in the app's join form as soon as that field is valid. | – |
| 4 | Put words under the tab icons on the narrow Duo screen as well, and keep the back button in the same place on every screen. | Home · Nights · Chats · Profile · Admin |
| 5 | Make report and block visible: a "⋯" button on each message or in the chat header, and a "Report or block" item in Chat info. | "Report this message" · "Block Bertie" |
| 6 | Add "Change password" to the app's "Your account". | "Change password" |
| 7 | Settle on one booking flow and one set of words across app and website. Use "Count me in" for the button only; give the box heading a different name. Show the five promises collapsed with a link once already agreed. | Box heading: "Book your place". Steps: "Check the house rules" → "Anything we should know?" → "Count me in". Sheet title: "Before you book" (not "Before you RSVP"). |
| 8 | Make the name switch say the same thing everywhere. | "Show my full name to members. Off: members see only your preferred name." |
| 9 | Make the delete text consistent with what actually happens. | "This removes your profile, bookings and photos. Messages you've sent stay in chats, without your name. It can't be undone." |
| 10 | Explain the reference photo in plain words. | "Only the organisers see this. It helps us find you in the night's photos, for example if you ask us to take one down." |
| 11 | Website join form: style the reference-photo picker as a proper button; remove "Best way to reach you" when Email and Phone are already asked for (or explain it). | "Choose a photo" · "Other way to reach you (optional), e.g. WhatsApp" |
| 12 | Fix the out-of-date privacy promise in the terms. | Drop "All guests will have stated their photo preferences in this form." |
| 13 | Label the photo viewer buttons and match the counts. | "Save photo" · "Share" · "1 of 79" |
| 14 | When saving is blocked, offer Settings. | "To save photos, allow MCR Gents to add to your Photos. [Open Settings] [Not now]" |
| 15 | Put "Give your place back" on Home under "You're going", and say on the website too that you'll leave the chat. | "Can't make it? Give your place back" · "You'll also leave the night's chat." |
| 16 | Add close buttons to the app's sheets (New message, Delete account, Edit profile) and a "Saved" message after Save. | "Cancel" · "Saved" |
| 17 | Replace jargon on the admin screens. | "RSVP reminder" → "Reminder to people who haven't replied"; "Push" → "Send to phones"; "Event assets" / "Share card" / "Sharing" → one name, "Link preview"; "Workspaces" → "Tools"; "Admin mode: Off" → "Organiser view: off"; "placeholder profiles" → "profiles we added for people not yet signed up". |
| 18 | Show waiting app-access requests in the Overview's "Needs you" list. | "2 gents are waiting for the app. Review" |
| 19 | Show a warning on dev/UAT send buttons, because the dev database holds real members. | "Test site: this will notify real members." |
| 20 | Small copy fixes: "Alfie first name" → "Alfie's first name"; on the admin event row show "1 going" not a bare "1"; label the notification filters "Unread / Read"; replace "gold dot" with a short explanation. | – |

---

## What was changed and put back

- Alfie's place at "E2E test event (ignore)": booked on the website, given back in the app, booked again in the app, then **given back on the website**. It's now back to "No one has booked yet."
- The door tick for Alfie: **ticked, then unticked** (0 of 1 here).
- Alfie's bio: " REVIEW" was added, then **removed and saved**. Checked afterwards on the website profile: "Automated test account. Run 2026-11-30T23:53:15.586Z".
- **Left in place** (test-only data):
  - two hellos in the test event's chat: "Hello all, looking forward to it (review test)" and "Hello from the app (review test)";
  - "Good to meet you (review test)" in Alfie and Bertie's one-to-one chat.
- **Not done on purpose:** the reminder was not sent (it would reach real members on dev); the open chat report was not touched; no account was created; no photo was uploaded.
- **Simulator state:**
  - **MG Review Duo 3** is left signed in as the test admin, and the app is denied permission to add to Photos. I was told to stop driving that device before I could sign out.
  - **iPhone Duo 30FE1C2A** is left signed in as the test admin.
