# Morning report: overnight review and fixes (1–2 December 2026)

Everything below is on `dev` (pushed). It's deployed to the **dev Worker** (dev.manchestergents.com) and the **UAT test Worker** (mg-site-uat.leoleung.workers.dev). **Nothing went to prod.** The app is rebuilt and installed on all three Duo simulators.

## Where it stands

- **E2E:** 73 of 76 pass on dev and on the UAT Worker. The 3 skips are the maintenance-mode tests, which need a separate URL.
- **Unit tests:** 46 on the website, 81 in the app.
- **Builds:** lint, the build and the iOS export all pass.
- **Reviews:** two rounds each by four reviewers:
  - architect (security and cost);
  - UI/UX designer (with the Expo and iPhone Duo guidance);
  - compliance (App Store, Google Play, UK GDPR/PECR);
  - everyday users aged 19 to 60.

  Their reports are in `documentation/reviews/` (`round1-*.md`, `round2-*.md`). I fixed everything they raised that engineering could fix. Round 2 mostly confirmed the round 1 fixes; I fixed its new findings too and checked the riskiest ones on the simulator.

## What changed overnight (highlights)

**Security and cost**
- **Security headers:** on every page, API reply and static file. The CSP is report-only for now.
- **Sign-in:**
  - The open redirect is closed.
  - Sign-in gives one message for "who's a member", so nobody can probe the member list.
  - A per-IP sign-in limit.
  - An 8-character minimum for new passwords.
  - Requests from other sites that carry the website cookie are refused.
- **Tokens:**
  - The app's sign-in token is signed with its own secret, so the N100 can't mint one.
  - Chat uses 1-hour chat tokens.
  - The chat server changes are coded, not deployed (see decisions).
- **dev and UAT:** they hold real member data, so the beta gate now covers the API too, and the site no longer trusts a spoofable host header.
- **Booking:** two people can no longer get the last place on a night, and past nights can't be cancelled.
- **Cost:**
  - Middleware makes one cached call instead of three.
  - Sessions take one query instead of three.
  - Gallery counts are cached per Cloudflare location.
  - The app's Profile tab went from 17 requests to 1.
  - Estimated Worker and database load per active member is now about a third of what it was. Pinstripe on the N100 is the new thing to watch.

**Compliance (store readiness)**
- **Sign-up:** a required "I'm 18 or over".
- **Privacy:**
  - A full privacy policy. It still has `[placeholders]` for you, and retention is worded to match what the code really does.
  - A public `/delete-account` page.
- **Reporting:** members, photos and group chats can now be reported, with reasons, and admins see the reports on the website and in the app.
- **Emails:** an "emails about nights and club news" switch, plus an unsubscribe link and one-click unsubscribe headers. Reminders for nights you're going to still arrive.
- **App permissions:** trimmed to what's used, and a privacy manifest is added.
- **Photo consent:** stays retired. The compliance reviewer suggested a "Don't feature me" switch; I didn't add it.

**Design (website and app)**
- Covers are toned navy and gold, and the same night gets the same cover everywhere. Past nights keep their own cover.
- Avatars without a photo show the member's first letter in Thelorin. The members wall gives every tile a distinct name.
- One booking flow and one set of words: Count me in, then Before you come, then You're going. No "RSVP" or "book" anywhere members can see.
- The app admin tab was rebuilt to match the website admin: the night, "Needs you", "Coming up", and Tools.
  - Reminders now only send after a confirm. Before, one tap sent a real reminder.
- **iPhone Duo:** layouts follow the space you actually have. Details and chats open inside the tab you're in, so the tab bar or rail stays. Scroll position survives folding. Two-pane views open something instead of an empty pane.
- **Expo guidelines:** design tokens and ThemedText, `@expo/ui` switches and date pickers, native context menus and link previews, haptics only when something is committed, and Dynamic Type limits.
- The welcome and sign-in screens were rebuilt, change password was added to the app, and the blurred chat bug is fixed.
- Test nights (`Event.isTest`) never lead the site any more. They still show in lists.

**Database:** two additive migrations on dev and UAT, both checked with `migrate status` first:
- `age_email_reports`: age confirmation, the email switch, the reports table, and indexes.
- `event_is_test`.

Nothing was dropped.

## Things to know

- **UAT DB password:** at about 01:00, a command's error output printed the UAT database URL, password included, into my local tool log. It went nowhere else: not chat, commits or files. Rotate it if you want to be safe (`bin/pgdb` on the N100).
- **Dev and UAT test secret:** `APP_TOKEN_SECRET` is set on the dev Worker only. I removed it from UAT because it broke chat in the TestFlight builds your beta testers have. Set it on UAT once a new UAT build ships.
- **Saved home-page copy:** dev's home-page settings still say "Suits on…" and "Stay for the full two hours". That text comes from the saved settings, not the code. Change it in Admin, then Home page, on dev and UAT.
- **Open TestFlight builds:** they keep working against dev and UAT.

## Decisions for you

1. **Copy only you can write:** price, dress code, end time, who the club is for, and how often nights run. Newcomers looked for all of these and found nothing.
2. **Chat server:** deploy the new version, which accepts only chat tokens and closes chats after a password reset. It needs a go-ahead for the N100. Deploy it after new app builds are out. Its tests need a Postgres instance I didn't have locally.
3. **Store submission blockers:**
   - deploy prod chat and set the store build's chat URL;
   - say who the data controller is (name and address) for the policy;
   - make sure privacy@manchestergents.com exists;
   - turn off or disclose Pinstripe's ImgBB backup copies;
   - create a demo account for App Review;
   - restore the store submit keys;
   - decide the app's store name ("MCR Gents" or "Manchester Gents").
4. **Sign-up checks (architect, high):** email verification, admin approval before the member list, guest lists and chat open up, and no silent takeover of door placeholders.
5. **Dev and UAT data:** anonymise them, or put Cloudflare Access in front of the test hostnames.
6. **Announcement emails:** past 50 they're still at risk on Workers. The fix is Cloudflare Queues; I can build it on your OK.
7. **Prod cutover:** move the column-drop migration to after the switch (expand, switch, contract), create the prod Hyperdrive, and set `APP_TOKEN_SECRET` on prod. `cf.sh` now refuses a prod deploy without both.
8. **Retention clean-up jobs:** the policy is worded around their not existing yet. Build them if you want the shorter retention periods.
9. **Pinstripe:** checking uploads before they reach the gallery (from earlier).
10. **"kink shaming" in the community guidelines:** compliance flagged a small App Review risk. It's your wording, so I left it.
11. **Housekeeping:**
    - Homebrew relinked openssl@3 to @4 when CocoaPods installed.
    - An agent downloaded Prettier.
    - The `@react-native-community/datetimepicker` dependency is now unused and can be removed.

## Not verified

Dynamic Type at the largest sizes, VoiceOver, the Duo in inner landscape, and Android: none of these were run. Scrolling in long chats with the new native menus needs checking on a real phone. The CSP is report-only and has nowhere to send reports yet.
