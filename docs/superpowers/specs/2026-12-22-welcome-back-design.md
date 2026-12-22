# Welcome back: confirming emails and the "what's new" story (2026-12-22)

Leo approved this in chat on 2026-12-22 ("Go ahead"). Things he didn't decide himself are marked *(call)*.

## Why

Go-live is 1 January 2027. Every member signs in afresh that day. The 135 members on live all have an email address, but the email check's migration marked them all as confirmed without asking. New members have to confirm theirs, so existing ones should too. Once they're in, they should see what has changed since the old site and be asked, last of all, to support the club.

The 41 placeholders (made-up addresses, can't sign in) are left alone: they confirm a real address when they join.

## Goals

1. Each existing member confirms their address once, at their first sign-in after launch, and can correct it there.
2. Each existing member sees the story once on the website, straight after that.

**Not goals:** a story in the app (it keeps its own "What's new" list and never mentions support: Apple 3.1.1), a story for people who join after launch, a CMS for the slides.

**Would be a failure:** a member locked out because an email never came and nothing on the screen helps; beta testers on UAT or dev locked out (their emails go to one test inbox); a slide that promises something that isn't there.

## Approaches

**Confirming.**
- *Hold them at "Check your email", as for new members* (chosen): one rule for everyone, and the screens, limits and "Change email address" exist.
- *Let them in with a reminder banner:* gentler, but many would never do it.
- *Count the launch email's own link:* only reaches those who open that email.

**When existing members are reset.**
- *A script run on live at launch* (chosen, *call*): a dry run first, can be undone, and refuses any other database.
- *A Prisma migration:* would also run on dev and UAT, where confirmation emails never reach the member.

**The story.**
- *Our own full-screen window on the website* (chosen): React and CSS, no new packages.
- *A video:* can't be read by a screen reader, can't hold live buttons, and has to be remade for each change.

## Confirming the address

- `scripts/ask-to-confirm-email.mjs` clears `emailVerifiedAt` where it equals `createdAt` (nobody has really confirmed) and the account isn't a placeholder or a test member. Dry run unless `--yes`. `--undo` puts it back for those who haven't confirmed since. It refuses any database but `manchester_gents_prod`.
- "Check your email" sends the link by itself when none has gone to this address, once each time the screen opens *(call)*. Website and app. If it fails, the words and "Send it again" are as now.
- Existing members get their own words, on both screens and in the email: they're still a member, and we're asking everyone to confirm the address we have. An existing member is one whose `welcomeEmailSentAt` is set.
- No second welcome email.
- **Resetting a forgotten password by the emailed link confirms the address,** as it proves the same thing. A link an admin makes and sends by hand doesn't. `PasswordResetToken.sentTo` holds the address a link was emailed to, and is empty for an admin's.

## The story

- Website only, full screen, over the page they were going to, after the email check. Once per member, on any device: `User.whatsNewSeenAt`. Set when they finish or skip. People who sign up get it set at sign-up, so they never see it.
- Slides move on by themselves (about 6 seconds, longer for more words). Progress bars at the top, tap right or left to go on or back, hold to pause, arrow keys, Skip and Escape. The last slide waits.
- With "reduce motion" on, nothing moves by itself.
- A real dialog: focus stays inside and returns, slides are announced, and it can be paused with a button, not only by holding.
- Slides:
  1. Welcome back to the new Manchester Gents
  2. Every night has its own page: the countdown, who's going, your place
  3. Chats have moved here from Instagram
  4. Photos from the night, to look through and save
  5. Members, and the gents you've met
  6. The app. Store buttons only once an admin has set the store links; until then it says the app is on its way
  7. Support the club. Only when support is open (`isSupportOpen()`) and only for members who don't already support it. Otherwise the app slide is last
- Navy, gold and Thelorin. No tailoring motifs. Nothing that says the club is only for men beyond the club's own name for its members.
- **Leo sees a clickable mock-up before any of this is built.**

## Support the club on launch day

Leo agreed to open it on 1 January, which replaces "after the store reviews are through" in the supporters design. It needs the live Stripe keys on the prod Worker, the `supporters` migration on live, and Leo's own test payment and refund. If it isn't ready, the story ends on the app slide by itself.

Small risk he was told about: an app reviewer with the review account could sign in to the website and see it.
