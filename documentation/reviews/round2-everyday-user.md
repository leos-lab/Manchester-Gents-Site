# Round 2: the everyday-user review

Date: 1 December 2026, about 01:20–02:00. Dev only (dev.manchestergents.com, app `com.manchestergents.app.dev` pointing at dev). Nothing on prod was touched, no code was edited and nothing was committed or deployed.

What changed since round 1 (`3e90abd..HEAD`): website fixes (`d7f4be4`), app admin rebuild (`9b6145c`), app round 1 fixes (`bdbab28`), report reopening (`b583fb0`), and the round 2 architect and compliance fixes (`dc4c9ba`, `20a6f36`).

How it was done:
- **Website:** headless Chrome at 390 px and 1280 px.
  - Signed out (Jake, Mark), as test member Alfie, and as test admin Archie (Graham).
  - Screenshots and page text came from `scripts/review-shots.mjs`.
  - A small driver clicked through the join form, the booking flow, the chat and the photo viewer. It never pressed "Create account".
- **App:** the approved iPhone Duo simulator (30FE1C2A…).
  - Alfie and Jake used the **closed** (outer) screen, 678×466 pt, where the tabs are an icon rail on the left.
  - Graham used the **open** screen, 669×951 pt, where the tab bar has words. Alfie's photo and profile tasks were also done there.
  - The hinge was put back to open, 180°.
- **Personas:** the same four as round 1.
  - **Jake, 19:** newcomer on his phone. Skims and taps the first yellow thing.
  - **Mark, 45:** newcomer on a laptop. Reads every word.
  - **Alfie:** a member.
  - **Graham, 60:** an organiser. Reading glasses, taps a bit off-target, put off by jargon and wordless icons.

**Screenshots** are in `/Volumes/claude/claude-501/-Users-leoleung--claude-spares-spare-ANNAy0/1d079569-6a51-460f-a809-20d58fadf0a0/scratchpad/review2/user/`. Paths below are relative to that folder:
- `web/guest`, `web/member`, `web/admin` and `web/join`: JPG, plus a `.txt` of each page's visible text.
- `app/`: PNG. `a…` is Alfie, `g…` is Graham, `j…` is Jake.

**Dev data caveat:** the only upcoming night is still "E2E test event (ignore)" at "Nowhere" in 2030. On one signed-out visit the home page showed it. On a later one it showed the no-night state ("The next night is on its way."). Both were judged.

---

## The short version

Round 1's worst problems are mostly gone:
- The event chat is readable.
- Join errors clear as you type.
- The app has Change password.
- Sheets have Cancel, and saving shows "Saved".
- "Couldn't save" now offers Settings.
- The photo count matches ("1 of 79").
- "Give your place back" is on Home.
- The delete text is honest.
- The organiser's Tools list is in plain words.

**12 of the 20 fixes are done, 7 are partly done and 1 is still open.** The open one is the biggest: a newcomer still can't find out what a night costs, what to wear or who it's for.

There are two new problems an organiser or member would actually hit:
1. On the app's Reminders list, **one tap on a name sends a real reminder at once**, with no "Are you sure?". Each row also says "Sent by email", which reads as if it has already gone.
2. After booking from the app's Home screen, **Home still says "Count me in"** until you pull down to refresh. Jake thinks it didn't work.

---

## Status of the 20 round 1 fixes

| # | Fix | Status | What I saw |
|---|---|---|---|
| 1 | Price, dress code, end time, who it's for; frequency matches reality | **Still open** | The night page says "Tuesday 1 January 2030, from 7pm, at Nowhere." It has no price, no dress code, no end time and nothing about who the club is for. "Dress sharp" has gone from the home page. When no night is announced, the home page says "Relaxed socials at The Lodge for gents who like to dress well. Suits on, good drinks…", which is the only hint about clothes. The photos show black tie, so Jake now thinks he needs a dinner jacket. Home says "Stay for the full two hours", while a past night shows "9pm Doors open · 12am The night wraps up", which is three hours. "Monthly" is no longer claimed. `web/guest/guest_events_latest_390.jpg` |
| 2 | Blurred event chat; see-through header overlapping DMs | **Fixed** | The event chat is sharp and readable on the outer screen, and the title sits clear of the messages. `app/a06-event-chat-readable.png` |
| 3 | Red errors clear as each field becomes valid (app join) | **Fixed** | "Enter a valid email address." disappeared as soon as the address was complete. The password rule ("At least 8 characters.") now shows before you fail. The keyboard has a Done bar and the field stays visible. `app/j03-join-errors.png`, `app/j04-join-error-clears.png` |
| 4 | Words under the tab icons on the narrow screen; back button in one place | **Partly fixed** | The wide screen has words (Home · What's on · Chats · Profile · Admin). The outer screen's rail is **still four or five icons with no words**, and so is the bell. Back is now always the round button in the left column. `app/a01-closed-home-rail-no-words.png` |
| 5 | Make report and block visible | **Partly fixed** | **App:** the chat's "⋯" menu has "Report a message", but tapping it only explains the hidden gesture ("Press and hold the message, then choose Report this message"). Block isn't in the menu. **Website:** each message has a "⋯" with Report and Block, but it is invisible on phones (see new finding 3). The photo viewer now has a "Report" button on both. `app/a07-chat-more-menu.png`, `app/a08-report-explains-long-press.png` |
| 6 | Change password in the app | **Fixed** | Your account → "Change password" opens a clear sheet: Current password / New password / "At least 8 characters." / Type it again, with a Cancel button. `app/a16-your-account-change-password.png` |
| 7 | One booking flow and one set of words | **Partly fixed** | **App:** one sheet, "Before you come". It says "You've agreed to the community terms… Show them" (collapsed), with an optional note and "Count me in". **Website:** still two steps ("Before you come, Step 1 of 2" then "Anything we should know?, Step 2 of 2"), and step 1 still prints all five promises and the photography notice in full, each marked "(agreed)". The note hint differs: the app says "dietary needs, access, or a friend you'd like to bring along", while the website says "Access needs… Please don't include health details." "RSVPs" is still in the home page's Get the app text. `app/a02-before-you-come.png`, `web/member/rsvp-1_390.jpg` |
| 8 | Name switch says the same thing everywhere | **Fixed** | The website join, app join, app Edit profile and admin page all say "Show my full name to members / Off: members see only your preferred name." |
| 9 | Delete text matches what happens | **Fixed** | Profile, the delete sheet and the website all say: "This removes your profile, your places at nights and your photos. Messages you've sent stay in chats without your name. It can't be undone." The sheet has Cancel and asks for your password. `app/a17-delete-account-sheet.png` |
| 10 | Explain the reference photo plainly | **Partly fixed** | App join now says "…it helps us find you in a night's photos, for example if you ask us to take one down." The website join, the website profile and app Edit profile still say "if there's ever a question about a photo or a review". Mark still asks "a review of what?" |
| 11 | Proper photo button; "Best way to reach you" | **Partly fixed** | The website now has a real "Choose a photo" button (150×40). "I don't have Instagram" now shows "Other way to reach you – For example WhatsApp. Without Instagram, this is how the team gets in touch." It isn't marked optional and still sits right above Email, so Mark still asks why email isn't enough. `web/join/j1b-no-instagram_390.jpg` |
| 12 | Drop the false "photo preferences" sentence | **Fixed** | The guidelines' "Respect for privacy" now reads "Don't share photos or video of other members without asking them first…". |
| 13 | Label viewer buttons; match the counts | **Partly fixed** | The app shows "1 of 79" with "Save photo" and "Report" in words, and the website has "Save photo" and "Report". The app's **share button is still an icon with no word**, and "Save photo" sits over the gold watermark, so it is hard to read. The website caption still shows "31/10/2026 at 20:56" for a night held on 24 October. `app/a11-viewer-1-of-79-save-photo.png` |
| 14 | Offer Settings when saving is blocked | **Fixed** | "Can't save to Photos – To save photos, allow MCR Gents to add to your Photos. [Not now] [Open Settings]". `app/a12-cant-save-open-settings.png` |
| 15 | Give your place back on Home; say you'll leave the chat | **Fixed** | Home has "You're going · Can't make it? Give your place back" (after a refresh, see new finding 2). The dialog and the website both say "you'll also leave the night's chat". `app/a05-home-after-pull-refresh.png`, `web/member/give-back-confirm_390.jpg` |
| 16 | Close buttons on sheets; "Saved" after Save | **Fixed** | New message, Edit profile, Change password and Delete account all have Cancel at the top left. Edit profile has Save at the top right and shows "Saved – Your profile is up to date." Only the admin cover picker sheet still has no Cancel. `app/a14-edit-profile-cancel-save-top.png`, `app/a15-saved.png` |
| 17 | Replace admin jargon | **Partly fixed** | The app's Tools list is plain: "Reminder to people who haven't replied", "Messages – sent to phones, and by email if you like", "App access", "On the door". The website uses "Send to phones" and "Members who haven't replied". Still there: "Sharing – The share card and promo photos", "Promo (0)", "night-time placeholder" (cover picker), the "Placeholders" filter next to "profiles we added for people not signed up yet", and "Admin mode: On/Off" in the website menu. `app/g03-admin-night.png`, `app/g10-cover-picker.png` |
| 18 | Waiting app-access requests in "Needs you" | **Fixed (in code)** | The website and app overviews add "X asked for the iPhone app… Approve or decline" when someone is waiting. Nobody is waiting on dev ("All caught up – No one is waiting for the app"), so it couldn't be seen live. |
| 19 | Test-site warning on send buttons | **Fixed** | "Test site: this will notify real members." appears in red on the website's Messages page (twice) and on the app's Reminders and Messages screens. |
| 20 | Small copy fixes | **Fixed** | "Show Alfie's full name to members" now has the apostrophe. Admin night rows say "0 going. No cover yet." The filters say "Unread / Read". "Gold dot" is replaced by "Come to a night, and the gents you meet will say so here." Notifications still opens on "Read" when empty, which is minor. |

---

## Round 1 tasks again, by persona

**Jake (phone, outer screen).**
- "Is it for me?" Still only partly answered. Nothing says who the club is for, what it costs or what to wear.
- The app welcome now has a line about the club ("Nights out across Manchester, a chat for each one, and the photos afterwards.") plus links to Community guidelines and Privacy policy.
- He still can't look around before joining, and he is greeted with "Good to see you." on his first visit.
- The app join form behaves well now: errors clear, the rule shows up front and the keyboard no longer covers the field.
- It still shows five thin bars with no "Step 1 of 5". The website says "Step 1 of 4".

**Mark (laptop).**
- He reads the join form without help.
- Step 1 is clean.
- Step 2 has a proper button.
- He stopped at the reference photo, as instructed: no uploads.
- The terms page no longer contains the false sentence.
- The Get the app page on dev still talks about TestFlight, but on the live site it shows only the two buttons and a footnote, so that is fine.

**Alfie (member).**
- He booked, chatted, saw who's going, saved a photo (Settings path), edited his bio ("Saved"), opened Change password and Delete account and cancelled both, and gave his place back.
- Everything worked.
- The rough spots are new findings 2, 4 and 9.

**Graham (organiser, open screen).**
- The Admin tab now opens on the next night, "Needs you" (three items in plain sentences) and "Coming up", then Tools.
- He found "Open the guest list" and "On the door".
- Tick and untick at the door still works well ("1 of 1 here", green tick, "1.51am").
- Reports, App access and the cover picker are all reachable.
- The cover picker's dead end is gone: "Upload a promo photo" is right there.
- The new problems are on the Reminders and Messages screens, and the shrinking tab bar (new findings 1, 5 and 6).

---

## New stumbling blocks, ranked

| # | Who | What happens | Suggested on-screen wording |
|---|---|---|---|
| 1 | Graham | **App Reminders: one tap sends.** Every row in "130 members haven't replied…" is a button. A single tap anywhere on it, including a mis-tap while scrolling, sends a push or email at once, with no confirmation. Each row's second line, "Sent by email" or "Sent to his phone", reads as if it has already been sent. The only instruction ("Tap someone to remind him…") is the footer under 130 rows. On dev these are real members. `app/g05-reminders-sent-by-email.png` | Row line: "Will get an email" / "Will get a phone alert". A clear "Remind" button on the right is the only thing that sends. Confirm with "Remind Gavin? He'll get an email about E2E test event. [Cancel] [Send reminder]". Put the instruction at the top: "Tap Remind next to someone to send him a nudge." |
| 2 | Jake, Alfie | **App Home doesn't update after booking.** He taps "Count me in" on Home, sees "You're going.", taps Done, and Home still shows "Count me in". It only changes after pull-to-refresh. Giving the place back updates straight away. `app/a04-home-still-count-me-in-after-booking.png` | Refresh Home when the booking sheet closes. No new words needed. |
| 3 | Jake, Alfie (website on a phone) | **Website chat: Report and Block are invisible on phones.** The "⋯" next to each message only appears on mouse hover, so on a touch screen it is an invisible 30 px target. The guidelines say "choose Report on the message". | Always show the "⋯" on touch screens. Menu items: "Report this message" · "Block Bertie". |
| 4 | Alfie | **App "Report a message" only explains a gesture.** The "⋯" menu item opens a note telling you to press and hold. A worried member wants the button to do the job. Block isn't offered here at all. | "Report a message" then "Which message? Tap it to choose." In Chat info: "Report or block Bertie". |
| 5 | Graham | **The tab bar shrinks to one icon when you scroll** (open screen). After scrolling the Admin Tools list, the bar becomes a single shield bubble in the bottom-left corner. Graham doesn't know that tapping it brings the tabs back. On the outer screen the rail is icons only (fix 4). `app/g04-admin-tools-tabbar-shrunk.png` | Keep the full tab bar with words on screen at all times. |
| 6 | Graham | **App Messages: the tab bar covers the warning and the Send button.** At the bottom of the composer the floating tab bar sits on top of "Test site: this will notify real members." and half of "Send to phones". The Title box shows a grey "Doors open at 7pm" that looks already filled in. The app also never says how many people "All members" is, while the website says "Send to 134 gents". `app/g06-messages-tabbar-covers-send.png` | Placeholder: "e.g. Doors open at 7pm". Button: "Send to all 134 members". Leave room under the button for the tab bar. |
| 7 | Alfie | **The email switch contradicts itself across app and website.** The app says turning it off stops "reminders before the ones you're going to". The website says "Emails about your account and the nights you're going to always arrive." | One sentence for both: "New nights and club news. Reminders for nights you're going to and account emails always arrive." Or the reverse, whichever is true. |
| 8 | Mark, Alfie | **The booking note asks different things on app and website.** The app suggests "dietary needs… or a friend you'd like to bring along". Nothing else says friends can come, and it is a drinks night. The website says "Access needs… Please don't include health details", but access needs often are health details. | Both: "Anything the hosts should know? For example, you need step-free access, or it's your first night. Please don't share medical details." Drop "bring a friend" unless guests are allowed. |
| 9 | Graham, Alfie | **The Profile tab opens with the same big night picture as Home.** Graham thinks he pressed Home again. His own details start below the fold. `app/a13-profile-tab-looks-like-home.png` | Start Profile with a "Your profile" heading and his photo and name, and move "Your next night" lower or to Home only. |
| 10 | Mark | **The reference photo reason is still vague on the website and in app Edit profile** (fix 10). | Use the app join wording everywhere: "Only the organisers see this. It helps us find you in a night's photos, for example if you ask us to take one down." |
| 11 | Jake | **Joining shows five unlabelled bars in the app and "Step 1 of 4" on the website.** | App: "Step 1 of 5: About you". Better still, use the same number of steps on both. |
| 12 | Graham | **App Reports shows the message without context or consequences.** Buttons: Dismiss / Remove / "Remove and ban from chat". The website shows the surrounding chat and explains a ban. `app/g09-reports-no-context.png` | Under the buttons: "A ban stops Bertie posting in any chat until you lift it. He can still read chats and come to nights." Add "See the conversation". |
| 13 | Graham | **Counts disagree.** The website composer says "134 haven't replied", while the list beside it says "Haven't replied… 130 members". App Home says "3 new members in the last two weeks", while the Admin overview says "Three gents joined this week". | One count and one time window on every screen. |
| 14 | Mark | **Times read oddly.** "12am The night wraps up" (Graham reads 12am as noon). Home's "Stay for the full two hours" doesn't match 9pm–midnight. | "Midnight – the night wraps up". "Stay till the end, or carry on downstairs…" |
| 15 | Alfie | **The night page repeats itself.** In the app, "Open the event chat" appears twice and "You're going" appears three times (hero, box, "You're on the guest list"). On the website, "Count me in" stays in the hero while the booking box below has its own "Count me in". `app/a09-whats-on-night-detail.png` | One "You're going" block with one "Open the event chat". Hide the hero button while the booking box is open. |
| 16 | Jake | **The welcome says "Good to see you."** to someone who has never been. The white subtitle sits over faces in the photo and is hard to read. `app/j01-welcome-closed.png` | "Welcome to Manchester Gents." Put a dark band behind the subtitle. |
| 17 | Alfie | **Change password has no way out if you've forgotten the current one.** | Link under Current password: "Forgotten it? Reset by email". |
| 18 | Graham | **The "Cancel" buttons are gold text on a light grey pill**, which is low contrast for reading glasses. It is the same on every sheet. | Use white text on the pill, or the plain word "Cancel" in gold with no pill. |
| 19 | Jake | **Backing out of the app join form throws away what you typed** without asking. | "Leave without joining? What you've typed won't be saved. [Keep going] [Leave]" |
| 20 | Alfie | **No confirmation after giving a place back.** Home just changes back to "Count me in". | Brief note: "Done – your place is free for someone else." |
| 21 | Mark (website) | **Small form leftovers.** "Please check the highlighted fields." stays after every field is fixed. The website's password rule only appears after you fail (the app shows it up front). Each photo has an unexplained "Select" tick box, and screen readers hear "Open 856660297_…_n.jpg". | Remove the summary once the fields are valid. Show "Use at least 8 characters." under Password from the start. Label the tick box "Select to save several". Read photos as "Photo 1 of 79". |
| 22 | Mark (dev only) | **Get the app on dev contradicts itself.** "It's a test copy… never reach the real Manchester Gents site or other members" is untrue on dev, where the database holds real members. "Your details come from your account" sits beside "If… it doesn't work, create an account in the app." The live site doesn't show this text. | Drop the "never reach… other members" line. Change the last line to "If you can't sign in, tell us in the community chat." |

---

## What was changed and put back

- **Alfie's place at "E2E test event (ignore)":**
  - booked on the website, then given back on the website;
  - booked again in the app, then given back in the app.
  - Checked through the API afterwards: no booking, 0 going.
- **Door tick for Alfie:** ticked, then unticked in the app ("0 of 1 here").
- **Alfie's bio:**
  - " R2" was added and saved in the app;
  - the original text ("Automated test account. Run 2026-12-01T01:21:25.589Z") was saved back through the API and checked.
- **Simulator photo permission:** "Don't Allow" was chosen to test fix 14, then reset with `xcrun simctl privacy … reset photos-add com.manchestergents.app.dev`. The reset relaunched the app.
- **Left in place (test-only data):** one message, "Hello from the app (round 2 review)", in the test event's chat. Only test members are in that chat.
- **Not done on purpose:**
  - no reminder, message or announcement was sent (the "Remind" rows were not touched);
  - the open chat report was not touched;
  - no account was created;
  - no photo was uploaded;
  - no password was changed.
- **Simulator state:** iPhone Duo 30FE1C2A is left signed in as the test admin, as found. The hinge is open at 180°.

---

## Summary

The app has gone from "puzzling in places" to "mostly self-explanatory".
- Every round 1 blocker in the app is fixed: blurred chat, stale errors, no Change password, no Settings route, sheets without Cancel, and contradictory delete text.
- The organiser's Admin tab now reads like a to-do list.

Three things still stand between this and "nothing feels like a puzzle":
1. **Tell newcomers the basics.** Cost, dress code, end time and who the club is for are still missing everywhere (fix 1). This is the most-asked question and the cheapest to fix, but it needs the owner's words.
2. **Make sending safe for Graham.** One mis-tap on the Reminders list sends a real reminder, and "Sent by email" looks like it already has.
3. **Make safety tools findable without hidden gestures.** Report and Block are hover-only on the phone website, and long-press-only in the app.

After that, the remaining work is consistency: the booking flow and its note, the email-setting sentence, the reference photo reason, the step counts, and the head counts. These are small wording fixes.
