# Welcome back: confirming emails and the "what's new" story (2026-12-22)

Leo approved this in chat on 2026-12-22 ("Go ahead"). Things he didn't decide himself are marked *(call)*.

## Why

Go-live is 1 January 2027. Every member signs in afresh that day. The 135 members on live all have an email address, but the email check's migration marked them all as confirmed without asking. New members have to confirm theirs, so existing ones should too. Once they're in, they should see what has changed since the old site and be asked, last of all, to support the club.

The 41 placeholders (made-up addresses, can't sign in) are left alone: they confirm a real address when they join.

## Goals

1. Each existing member confirms their address once, at their first sign-in after launch, and can correct it there.
2. Each existing member sees the story once, straight after that, on the website or in the app, whichever they open first (Leo, 2026-12-22, later the same day).

**Not goals:** mentioning support in the app (Apple 3.1.1), a CMS for the slides.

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
- *Our own full-screen window* (chosen): React and CSS on the website, Reanimated in the app, no new packages.
- *A video:* can't be read by a screen reader, can't hold live buttons, and has to be remade for each change.

## Confirming the address

- `scripts/ask-to-confirm-email.mjs` clears `emailVerifiedAt` where it equals `createdAt` (nobody has really confirmed) and the account isn't a placeholder or a test member. Dry run unless `--yes`. `--undo` puts it back for those who haven't confirmed since. It refuses any database but `manchester_gents_prod`.
- "Check your email" sends the link by itself when none has gone to this address, once each time the screen opens *(call)*. Website and app. If it fails, the words and "Send it again" are as now.
- Existing members get their own words, on both screens and in the email: they're still a member, and we're asking everyone to confirm the address we have. An existing member is one whose `welcomeEmailSentAt` is set.
- No second welcome email.
- **Resetting a forgotten password by the emailed link confirms the address,** as it proves the same thing. A link an admin makes and sends by hand doesn't. `PasswordResetToken.sentTo` holds the address a link was emailed to, and is empty for an admin's.

## The story

- Full screen, over the page they were going to, after the email check. Once per member, on any device: `User.whatsNewSeenAt`, shared by the website and the app. Set when they finish or skip.
- **People who join on the new site get a welcome version** (Leo, 2026-12-22, while it was being built): "Welcome, Alfie.", and nothing about what has changed or moved. They aren't asked again for the photo they answered about while signing up, nor to support the club the day they join *(call)*. They're told apart by `User.ageConfirmedAt`, which only the new site's sign-up sets.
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
  7. "Use this as your profile photo?" shows the member their own reference photo, large, in the circle they cropped (Leo, 2026-12-22). "Use this photo", "Choose another", or "Not now, show my initial" with the initial members would see: the first letter of `getDisplayName`, so the preferred name when there is one. Without a reference photo (1 of 135 on live): "Now add your photo", their initial, and "Choose a photo". Waits for an answer, then goes on to support, or ends the story if there is no support slide. Only for members without a public photo; it sets `avatarPromptDoneAt` too
     - **The crop has see-through corners.** `ProfilePhotoUploader` saves a 400 × 400 circle as a PNG, and Pinstripe makes avatars JPEGs, so a reused crop gets solid black corners in the 4:5 frames (members wall, profiles). Sign-up's "use my reference photo" and the profile page do the same. All 134 live crops are 400 × 400 PNGs, and all 134 full originals are kept.
     - **Fix:** the uploader saves a square from now on. For the 134 already there, a script finds the same square in each original (the circle can be matched to it, within 1.1% on six made-up pictures) and saves that instead: once, from the Mac, as the website's servers can't process images. Until it has run, or where nothing matches well, `avatarFromPhoto` uses the original, which Pinstripe crops round the middle of the interest
  8. Support the club. Only when support is open (`isSupportOpen()`) and only for members who don't already support it. Otherwise the photo slide is last, or the app slide (with "See your evenings") for members who already have a photo
- Navy, gold and Thelorin. No tailoring motifs. Nothing that says the club is only for men beyond the club's own name for its members.
- **In the app** the first five slides are the same, then:
  6. "You're one of the first on the app", in place of "And there's an app". From February 2027 it says "The app goes where you go" instead, as they no longer are *(call)*
  7. The same photo slide as the website's: the second half of the app's current "What's new" screen, which this replaces. It still sets `avatarPromptDoneAt`
  - No support slide and no mention of it.
  - Someone who has seen the story on the website gets only the photo step in the app *(call)*.
  - Someone who saw it in the app first doesn't get it again on the website, so they never see the support slide. The invitation at the foot of the home page is theirs *(call)*.
- **Leo sees a clickable mock-up before any of this is built.**

## The confirm link and the app (Leo approved it on 2026-12-22)

Today the link always opens the website, which confirms the address by itself and offers "Open the app". The app claims `manchestergents.com` links only, our emails use `www.`, and no site serves the files Apple and Google check, so no link opens the app directly.

On a phone with the app, the link opens the app, which confirms and carries on to the story. Without the app, the website as now.
- Website: `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` for each stage's own app, also while "coming soon" is on.
- App: each stage claims its own web address, for `/verify-email` only; Android needs a verified intent filter.
- It needs a new app build, not an over-the-air update, so it must be in before the store submission (29 December).
- It doesn't sign anyone in: whoever asked for the link is already signed in where they asked *(call)*.

## Support the club on launch day

Leo agreed to open it on 1 January, which replaces "after the store reviews are through" in the supporters design. It needs the live Stripe keys on the prod Worker, the `supporters` migration on live, and Leo's own test payment and refund. If it isn't ready, the story ends on the app slide by itself.

Small risk he was told about: an app reviewer with the review account could sign in to the website and see it.
