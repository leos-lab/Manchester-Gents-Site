# Analytics for Manchester Gents

**Status:** approved by Leo 2026-12-24. Nothing is built yet. Things Leo said are marked *(Leo)*;
the rest are Claude's proposals. The legal points are an informed reading, not legal advice.

## Why

For internal analysis *(Leo)*: seeing what brings people to the club, whether they use the app, the website or both,
and how quickly app updates reach them. It's shown in the PinstripeHQ portal *(Leo)*.

## Goals

1. Website traffic: where visitors come from, sources and UTM tags *(Leo)*.
2. For each member: iPhone app, Android app or website, how many of each, and whether they use web and app together *(Leo)*.
3. How quickly each app update is taken up *(Leo)*.
4. A few other useful numbers *(Leo asked what else)*: joining, nights, active members, notification reach, failed updates.
5. The sign-in record can support an "online now" feature later *(Leo)*.

## Non-goals

- **Which device it is** *(Leo)*: no make, model, name or device ID. Only iPhone app, Android app or website.
  The iOS or Android version is collected and shown next to the member's name *(Leo)*: see section 1.
- **Building "online now".** This only leaves the groundwork (see that section).
- The rest of the portal: customer sign-in, mail, documents, status.
- Anything from chats or direct messages, location beyond a visitor's town, tracking of opened emails, and
  support payments (the privacy policy limits who sees those).

## Anti-goals

- Slowing or breaking sign-in, a page or an app update because counting failed. Counting is always best effort.
- A cookie banner, or an outside analytics company holding members' data.
- The published privacy policy or the store answers being untrue, even for a day.
- Putting the 1 January launch at risk.

## Constraints found

- **The portal doesn't exist.** `leos-lab/PinstripeHQ` is a Next.js 16 static export on the Worker `pinstripehq-site`.
- **The privacy policy** (`lib/consentContent.js`, shared by website and app) says "we don't use analytics or tracking tools".
- **Sign-in:** the app gets a 60-day signed token (`lib/appToken.js`), refreshed by `GET /api/v1/me` after 30 days; the
  website uses a NextAuth JWT cookie (`lib/auth.js`). Neither sign-in is recorded today.
- **iPhone or Android is visible without an app update.** The app's requests carry `X-MG-Client: app`, and the phone's
  networking adds a different User-Agent on each (Android `okhttp/…`, iPhone `…CFNetwork/… Darwin/…`). From the
  code and platform behaviour; **confirm with a real request from each before relying on it.**
- **Update checks** already carry a random per-install ID (`EAS-Client-ID`), the update in use (`Expo-Current-Update-ID`),
  the platform, runtime version, channel and recently failed updates (`Expo-Recent-Failed-Update-IDs`). The update server
  (`update-server/`, on the VPS) ignores them.
- UAT and dev hold real member data. This repo is public.
- **Every deploy, migration and store change needs Leo's OK each time.**

## Approaches

| | Approach | Trade-off | |
|---|---|---|---|
| **A** | **The club's own site counts; a small first piece of the portal shows it** | Some building, but members' names stay in the club's database and deleting an account deletes its records | **Proposed, following Leo's request for the portal** |
| B | Same counting, shown in the club's own admin area | Quickest, but every club admin would see it, and Leo asked for the portal | Dropped |
| C | A ready-made tool (Umami, Plausible, PostHog) | Good traffic charts for free, but it knows nothing about members, nights or our update server, so it would be a second place to look | Dropped |

## 1. Sign-ins: iPhone, Android or web

- A new table in the club's database, one row per sign-in: member, kind (iPhone app, Android app, website), signed in at,
  last used at, ended at and, for the app, the iOS or Android version and our app's version. Nothing else: no User-Agent, IP address,
  make, model or device ID.
- **Recorded at sign-in** *(Leo)*, on both routes: the app's login and NextAuth. The row's random ID goes in the app token
  and the website cookie, and is kept when the app token is refreshed or replaced after a password change, so later requests know
  which row they belong to.
- **iOS and Android versions** *(Leo: next to names)*: the app sends its iOS version (27.2) or Android version (16) and its own store version
  (1.0, build 5) with its requests, and the row is updated when either changes. JavaScript only, so it can go out as an app update. Older
  copies of the app show "unknown". Nothing is collected for the website. The page shows it beside each member and as totals.
- If the kind can't be told, it's saved as "app, type unknown", never guessed.
- **Last used** is updated by signed-in requests, at most every 5 minutes per row, without holding up the reply.
- **Ended** when the website signs out. The app's sign-out doesn't tell the server, so those go quiet instead.
  A password reset or "log everyone out" ends the rows it signs out. Changing the password on the profile ends the member's
  other rows and keeps the one they're using.
- A website row also ends when its cookie expires, 30 days after signing in (page views don't renew it). Otherwise a
  regular's monthly sign-in would show as "Web 2".
- **In use** means not ended and used in the last 30 days. "iPhone ×2" means two sign-ins in use, so signing out of the
  app and back in within 30 days can briefly count twice. Signed-in means signed-in, not installed.
- **People already signed in to the app** are picked up the next time they open it: a token without a row ID has one worked out from
  it, and `GET /api/v1/me` makes the row after its reply. No token is reissued for it: the app saves whatever new token it's sent,
  even after signing out. The usual 30-day renewal carries the ID on. On the website, it's their next sign-in, within 30 days.
- Rows are deleted with the account, and 12 months after last use. Test members (`isTest`) are left out of every number, and so
  are the two store review accounts, by a separate list. Don't mark those as test members: test members' reports alert nobody,
  and the review notes promise action on reports.
- **Trend:** once a day, the totals (members active in the last 30 days: web only, app only, both) are saved as plain numbers with no
  names, so January can be compared with March. This can't be backfilled.

## 2. Website visits

- A small script on the site sends each page view to the site's own address: the page, the referring site, UTM tags
  (source, medium, campaign, content). The server adds the country, region and town (Cloudflare's own estimate; Leo asked for geography, 2026-12-24) and phone, tablet or computer.
- **No cookies and nothing stored on the visitor's device.** To count people rather than pages, the server makes a one-way code from
  the IP address, User-Agent and a random value that changes daily and is then destroyed. Neither input is saved.
  So visitors are per day: "visitors this month" adds up daily visitors, and the page says so.
- Visits are never linked to a member, even when signed in.
- **Pages are saved as patterns:** `/members/[handle]`, `/chat/[room]`. Query strings are dropped apart from the UTM tags, so
  reset and confirmation links never reach the table. Public night pages keep their address. Referrers keep only the site name.
  UTM values are cut to a short length.
- Left out: `/admin`, signed-in admins, known bots, and the inside of the app.
- **Opting out:** a "Don't count my visits" switch on the privacy page, saved in that browser. Global Privacy Control is
  honoured too.
- Visits are saved with the **date only**, not the time, and nothing of a member. On a day when only one person joins, someone holding the whole
  database could still guess which visit was theirs, so the policy says what we save, and never that a match is impossible.
- `/coming-soon` is counted. The middleware must let the counting address through while "coming soon" is on, and the redirect
  must keep the UTM tags (it drops them now). The page first asked for isn't recorded.
- **Joining:** a sign-up on the website adds a "joined" with only the date and that day's visit's source, and no visitor code.
  Someone who visits on Monday and joins on Friday counts under Friday's source.
- Rate-limited like the site's other open routes, for each sender and for everyone together, and a day keeps at most 20,000. Rows are kept for 13 months.
- **Cloudflare's own request logs and traces are off** for the site: they would keep each visitor's address and browser for up to 7 days, which the policy says we don't.
- **Link maker** on the analytics page: pick a page and a source (Instagram bio, story, post, email, poster) and a name, and
  copy the tagged link. Instagram often hides where a visit came from, so tagged links are the reliable way to know.

## 3. App updates

- The update server notes each check: a one-way code of the install ID, platform, channel, runtime version, the update in use,
  whether it was the latest for that version, and whether an update had failed. **It never delays or fails the phone's reply.**
- It passes these in small batches to the site for that channel (live, UAT, dev), signed with a shared secret. Batches lost
  in a restart don't matter: the phone checks again next time.
- The club's database keeps one row per install (latest state), plus the first time each install was seen on each update, for the
  take-up curve. Never linked to a member.
- **Take-up** = installs on an update ÷ installs that checked in the last 30 days and can receive it (same platform and
  runtime version). Installs on an older runtime are shown as "needs the store version".
- The phone reports what it was running **before** the check, so the numbers can trail by one opening.
- Each update shows its publish date and message. The pointer files keep only the last 10, so these are copied to the club's database.
- iPhone and Android updates have separate IDs. They're shown side by side when the message matches and they were published within an
  hour of each other, otherwise on their own.
- Where nothing has been published for a runtime version, or it was rolled back to the built-in version, the built-in version counts as the latest.
- **Off switch in the app:** "Share app statistics" in the profile, on by default. Off, the app stops sending its iOS or Android version, the version
  already saved is cleared, and the app marks its update checks (`Updates.setExtraParamAsync`, in the installed `expo-updates`) so the server
  doesn't record them and has the site delete what it kept about that copy. Updates still arrive.
- Rows are deleted 12 months after an install was last seen.

## 4. From what the club already has

Calculated when the page is opened, nothing new collected:

- **Nights:** places, waiting list, turned up, no-shows, first-timers, and how many came back. Nights where the door list wasn't
  used show "not recorded", not 100% no-shows.
- **Joining:** signed up → confirmed email → first place at a night.
- **Notification reach:** members who can get a push (app or browser), and members who said yes to news emails.

## 5. The portal page

A first piece of the portal, following the portal plan's choice of one app on the PinstripeHQ site.

- The site moves from a static export to Next.js on Cloudflare Workers, as the club's site already is. The public page must look and
  behave exactly as it does now.
- **`/portal`** lists projects (one for now) and opens `/portal/manchester-gents/analytics`.
- **Only Leo gets in**, through Cloudflare Access with their email address, and the site checks Access's signed pass
  itself, so a mistake in Access's settings doesn't open the page. There's no database or password yet. Customer sign-in, and
  whether the club's owner sees this, belong to the full portal.
- The portal's server asks the club's site for the numbers, using a secret only the two servers hold. The browser never sees it.
  The portal **stores nothing**, so there's no second copy of members' names. If the club's site doesn't answer, the page says so.
- The dev portal reads the dev site; the live portal reads the live site.

```
Manchester Gents › Analytics     [7 days | 30 days | 90 days | 12 months]

 Visitors 412    Joined 18    Active members 96    On latest update 88%

 VISITORS   ▁▂▂▅▇▃▂   by day
   Sources          Campaigns            Pages          Places · phone/computer
 JOINING    signed up 18 → confirmed 16 → first night 9
 MEMBERS    web only 40 · app only 31 · both 25
   Name        iPhone          Android   Web   Last used
   A. Member   1 · iOS 27.2       –       2    today
 UPDATES    "Fix the RSVP sheet", 3 Jan   iPhone 91% · Android 82% · failed 0
 VERSIONS   iOS 27: 64 · iOS 26: 9 · Android 17: 14 · Android 16: 11
 NIGHTS     places 80 · turned up 71 · no-shows 9 · first-timers 12
 REACH      notifications 74 · news emails 58
```

(Made-up numbers.) PinstripeHQ's look, not the club's. Times are UK time. A mock-up goes to Leo before the page is coded.

## 6. "Online now", later

The chat server already knows who's connected at this moment, so a live green dot should come from there. The sign-in record adds app
or web, and a "last seen". That's good to about 5 minutes for someone moving around the site or app, but can trail by up to 50 minutes for
someone sitting in a chat, which barely calls the site. The chat server would have to pass on "last seen" too.

Showing this **to other members** is a different use from internal analysis. It needs its own line in the privacy policy and an
off switch, as WhatsApp has, when it's designed.

## 7. Privacy

**Lawful basis:** legitimate interests, for a small internal use. The sign-in kind comes from the request the phone
sends anyway. UK rules have allowed first-party visitor statistics without consent since February 2026, if people are told and can
object, hence the notice and switch. Leo can add this to the solicitor questions already on the launch list.

**To check before app counting goes live:** that no-consent rule is for overall statistics. The iOS or Android version is read from the phone and kept
next to a name, so it may not be covered, and members might have to be asked first instead of having a switch that starts on. If so, the switch starts off
and the app asks once. Everything else stays the same.

**Policy wording** (in `lib/consentContent.js`, with a new date). It goes live **in the same release** as the counting, never after:

- *What we keep and why*, new entries:
  - **How you sign in:** "whether you use the iPhone app, the Android app or the website, when you signed in, when you last used it and when you signed out. In the app we
    also keep your iOS or Android version and the app's version. We don't keep which phone or computer it was. It helps us see how the club uses them and decide what to improve (our legitimate interests). You can stop the app sending these versions in your profile."
  - **Visits to the website:** "we count visits: the page, the site or link that brought you, your country, region and nearest town (a rough guess from your internet connection), and whether you're on a phone, tablet or computer. To count people rather than pages, we turn your internet address and browser type into a code that changes every day, and we don't keep either of them. We don't save your name or account with any of it (our legitimate interests). You can turn it off on the privacy page of our website. If you join on our website, we count that too, with only the day and what brought you."
  - **App updates:** "the app tells our update server which version of the app you have, with a random number for that copy of the app, so we can see that updates arrive. We keep whether it's on an iPhone or Android, which updates it has had and which failed, when we first saw it on each version, and when we last saw it. We don't save your name or account with any of it (our legitimate interests). You can turn it off in your profile in the app, and we then delete what we've kept the next time the app checks for updates."
- *Who can see it*, added: "Only the people who run the website and app at PinstripeHQ see how you sign in and the visit numbers."
- *Who helps us run things*: "we don't use analytics or tracking tools" becomes "we don't use anyone else's analytics or tracking tools. We keep a few simple
  counts of our own, described above."
- *Cookies*, two paragraphs: "The website uses only the cookies it needs to keep you signed in and secure. The one addition is the payment window on the website: it's Stripe's, and opening it sets Stripe's own cookies, to take the payment and prevent fraud. We use no analytics or advertising cookies, so there's nothing to accept." and "We count visits ourselves, without cookies. A few of your choices, such as not counting your visits, are saved on your own device."
- *How long we keep it*: how you sign in, until you delete your account or 12 months after you last used it; visits, 13 months; app versions and updates, 12 months after that copy
  was last used, or sooner if it's turned off.
- *Your rights*: the switch, and "ask us if you'd rather we didn't keep how you sign in". That request is handled by hand: the member's rows are deleted and a
  flag on their account stops new ones.

The policy promises to tell members about changes that matter: one line in the launch announcement.

**Store answers**, changed before the live release collects anything:
- Apple: add the Analytics purpose to User ID, and add Usage Data (product interaction) and Device ID (the update server's random number), linked to the user only where it is.
- Google: add the Analytics purpose to User IDs and Device or other IDs, and add App interactions. The live app is in Google's review, so don't edit the form until it's approved, unless Google's help says that's safe.
- Both, for the iOS or Android version: Apple's Other Diagnostic Data and Google's Diagnostics, for Analytics, as the closest fit, **linked to the user**.
- The app's own privacy file (`mobile/app.config.js`) needs the same change, which needs a new store build. It alters the runtime version, so never in an app update.
- **So app sign-ins and update checks aren't recorded on live until both stores' answers and the live builds have the change.** Website visits and website sign-ins don't depend on the stores.
- The app shows the same policy, so its wording has to be true at each release: the app parts are added when app counting starts.

## 8. Order

1. **Website counting** (this repo): visits and website sign-ins, with their privacy wording. Dev, then UAT, then live. Aim for live before
   1 January, as past visits can't be recovered. **If it isn't solid on UAT by 29 December, it waits until after launch.**
2. **App counting** (this repo and the update server): app sign-ins, update checks, and iOS and Android versions. On dev and UAT straight away. On live, with the first
   store build after launch, so the builds being submitted by 29 December aren't disturbed. If those are rebuilt before then for another
   reason, the privacy file goes in and this can start at launch.
3. **The numbers** (this repo): the private address the portal reads, including section 4.
4. **The portal page** (PinstripeHQ repo): mock-up, then build. After launch.

Step 1 breaks the launch list's suggested feature freeze of 24 December, so it needs Leo's yes when it comes to live.

## 9. Testing

- Unit tests: telling iPhone, Android and web apart (from real User-Agents); page patterns, with no token or handle ever kept; UTM and referrer clean-up; the daily code;
  take-up sums; bots and opt-outs.
- With counting broken (table missing, site down), sign-in, pages and app updates still work.
- End to end on UAT: sign in on web, iPhone simulator and Android emulator and see three rows; delete the account and see none.
- The private address refuses requests without the secret, and the portal page refuses visitors without Access.

## Left to the builder

Table and route names; how the last-used update runs after the reply; how the daily random value is shared between Workers and destroyed; charts; the bot list;
how the switch is laid out; batching details; index choices; clean-up of old rows (the club has no scheduled job of its own yet, apart from the `mg-uptime` Worker).
