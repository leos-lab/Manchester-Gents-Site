# Website supporter subscription: design (2026-12-22)

**Changed 2026-12-22, approved by Leo:** people pay in a window over our page, not on Stripe's page. The look is in `documentation/mockups/support-window.html`.

**Status: approved by Leo, 2026-12-22. Nothing is built yet.** Build plan: `docs/superpowers/plans/2026-12-22-website-supporter.md`. Choices Leo hasn't settled were made here by Claude and are marked *(call)*.

## Why

PinstripeHQ Ltd owns and runs the Manchester Gents website and app, and is in the red from its set-up fees. Members who want to can chip in every month: first to cover the running costs, then for extras for the club (Leo, 2026-12-22; this replaced "maybe a bit of profit"). It isn't a paid tier.

- Costs: about £362 a year, plus £198 already paid (`documentation/PinstripeHQ-cost-model.xlsx`).
- A supporter on £4.99 leaves £4.68 a month (£56.16 a year) after Stripe's fees. Fees are 2.2% plus 20p, so £2 leaves £1.76, £3 leaves £2.73 and £10 leaves £9.58.
- Needed in the first year: 10 supporters on £4.99, £47 a month: £30 of yearly costs, plus £17 to recover the £198 (Leo, 2026-12-22: break even in the first year). It takes all 10 for all 12 months. After that, 7 supporters cover £30 a month. Anything more goes on extras for the club. This assumes the company isn't VAT registered, and counts no accountant, bank or insurance.

## Goals

- A member can become a supporter on the website for **£4.99 a month, or an amount they choose** (Leo, 2026-12-22: "any contribution will make a difference to us"), change it, and stop without asking anyone.
- Supporters get a **badge** (Leo), shown on the website only.
- The page shows rough running costs, how many supporters there are and the goal (Leo, 2026-12-22: "full transparency").
- Money reaches PinstripeHQ's Starling account.

## Non-goals

- Selling or mentioning it in the app. An in-app option may follow later.
- Yearly payments, one-off gifts, or giving someone a badge by hand *(call)*.
- An admin screen for payments: Stripe's own dashboard does this *(call)*.

## It has failed if

- a supporter gets anything other members don't, apart from the badge (Leo: "no superpowers"): no early places, no extra features, no better position in lists;
- members feel pushed: no pop-ups, banners or reminders to people who haven't signed up;
- the app or its store listings point to it, which risks the app being rejected;
- someone keeps being charged after they leave the club.

## Approaches

| | How it works | Leo keeps, a year each | Trade-off |
|---|---|---|---|
| **A. Stripe, paying out to Starling** (chosen, *call*) | Member pays in Stripe's form, in a window over our page; the badge turns on and off by itself | £56.16 | A Stripe account to set up, and something to build |
| B. Standing order to Starling | Member sets up £4.99 a month in their own bank app | £59.88 | Free, but someone has to match payments to members and change badges by hand. Nothing tells us when one stops |
| C. Starling's Settle Up for business | A payment link, 1.6% each time | £58.92 | One payment per link: its terms describe no repeat payments, so members would have to pay again each month |
| D. GoCardless Direct Debit | Member gives bank details on GoCardless's page | £56.28 | About the same money as Stripe, takes days to clear, and has no Apple Pay or Google Pay |

A wins because the badge has to follow the payments without anyone looking after it. Leo wanted Starling to do it, but it doesn't take repeat payments.

## Constraints

- **Apple 3.1.1(a) and 3.1.3:** in the UK, the app and its store listing can't have buttons, links or calls to action for paying elsewhere. Telling members outside the app is allowed.
- **Apple 3.1.3(b):** something bought on the website may only be used in the app if it's also sold in the app. So the badge stays out of the app.
- **Google Play** counts badges as digital content.
- PinstripeHQ is a company, not a charity: it can look like a fundraiser, but never say "donate", "donation" or "charity appeal".
- Card details never touch our server: the card form is Stripe's own, shown in a frame.
- UK rules on subscriptions are due to tighten in 2027 (renewal reminders, cooling-off, easy ways to cancel). Leo checks them before the mock-ups, since they could change the page's wording or add a step.

## What members see

### Where it's found
- **Your menu** on the website (signed in): "Support the club", under "Profile and settings".
- **Your profile:** a "Supporting the club" section above "Your account".
- **The home page** (Leo, 2026-12-22): a closing section above the footer, only for signed-in members who aren't supporters. Mock-up: `documentation/mockups/support-home-section.html`, design A.
- **Not** in the footer, on public pages (the home page for visitors included) or in the sitemap. The footer is on the guidelines and delete-account pages, which the store listings link to.

### `/support-the-club` (signed-in members with a confirmed email)

**Mock-up: `documentation/mockups/support-the-club.html`** (its buttons switch between the states). It has the wording and layout; where it differs from this document, the mock-up wins. One exception (Leo, 2026-12-22): the page's rounded total and bar, and "we never show what each person gives", replace the exact figures and "we never show amounts" in all the mock-ups. From top to bottom:

- **The tone** (Leo, 2026-12-22): "less like we are thirsty for money", support given "from their heart". People before pounds, no targets to chase, no "you'd take us to", no "be the first". Not paying is plainly fine.
- **Headline and note:** "If the club means something to you, you can help look after it." Then a short note about the few costs, ending "If you can't, or you'd rather not, nothing changes. You're just as much a part of it." Supporters see a thank-you there instead, never the ask.
- **A quiet progress bar:** "4 members support the club", a thin bar, and "Together that's about £20 of the £47 a month it costs to run." It adds up what each supporter really gives, after card fees, to the nearest £5.
- **After £47 it carries on without a new target:** the bar shows running costs in gold and the rest in a softer gold: "That covers the £47 a month it costs to run. The other £10 goes on extras for the club."
- **The look** *(call)*: the evening lights from the night covers (`components/night/bokeh.module.css`, `.c3`) behind the headline, with the club logo large beside it (above it on a phone). When someone becomes a supporter, the crown from the badge settles onto the logo once; after that it just sits there. No movement if their device asks for less. The thank-you wall has its own darker band, and each cost has a thin gold line showing its size.
- **The amount:** the page shows only the £4.99 button (Leo). A small link under it, "Or choose another amount", opens the choice *(call on the figures)*: "Choose what feels right. Any amount makes a difference." £3, £4.99 (already chosen), £10 or Other, from £2 to £100 in pounds and pence. Under £2, fees take too much; £100 catches typing mistakes. Nobody sees what anyone else gives, and the badge is the same for every amount.
- **The button** names the amount, "Chip in £4.99 a month", with "Stop whenever you like. No hard feelings." Beside it: renewal, the 14-day refund and who gets the money. The final "Subscribe" button is in Stripe's form.
- **Thank you** (Leo, 2026-12-22): a wall of supporters' portraits and names with the badge, like the members page, each linking to their profile. In alphabetical order, so nobody ranks above anyone *(call)*. Someone who hides their badge isn't named: the line above says "That includes one supporter who'd rather not be named" *(call)*. With no supporters yet, the section is hidden. The page says before paying that names are shown and can be turned off.
- **Where it goes:** the running costs, then anything above that back into Manchester Gents (Leo): "things like club merch and extras for our nights", with a "Tell us" link to hello@manchestergents.com for ideas *(call)*. The Lodge already covers music and the venue. The page never talks about "paying back" anything (Leo). Last, the badge.
- **What it costs to run**, a month, rounded: hosting, photos and email £11; company and data protection fees £8; App Store membership £7; web addresses £4; admin and set-up £17; about £47 in all, with the date it was worked out. The admin line says what it is, "Registering the company and the first app store fees, for the first year only", because the page is meant to be open *(call)*. **It comes off by itself 12 months after the page opens**, or sooner if Leo sees that £198 has been recovered and brings its end date forward: the total drops to £30, and "in the first year" goes from the wording.

**What this promises:** money above the running costs is spent on Manchester Gents, so PinstripeHQ can't keep it as profit. The £198 already spent is recovered only through the admin line. Merch bought with it is for the whole club, not a perk for supporters *(call)*. Leo keeps a simple record of what comes in and what is spent on the club, so he can show it if a member asks.

How the count works *(call)*:
- It counts everyone who is a supporter under the rules below, including people who hide their badge. Only people who show their badge are named.
- **The money is worked out live from real amounts** (Leo, 2026-12-22), never supporters times £4.99. Add up each supporter's own monthly amount less its card fee (2.2% plus 20p each), then compare that with the running costs. The bar, "about £20 of the £47" and "the other £10" all come from that one sum.
- It moves when Stripe confirms someone joining, changing their amount or ending. A changed amount counts straight away, though they pay it from their next payment. Someone who has cancelled counts until their last paid month ends. Someone whose payment is failing still counts as a supporter, but their money doesn't until it goes through.
- **Fewer than three supporters whose payments are going through: no total and no bar,** only the count and "It costs about £47 a month to run." Otherwise the total would show what one person gives.
- **The total and the extra are shown to the nearest £5, and the bar to the nearest tenth** (Leo, 2026-12-22). Next to the list of names, an exact total would let members work out what the last person to join gives. The bar comes from the rounded figures, so nothing finer reaches the browser. The real sum still decides whether the costs are covered; until they are, the page never shows the full £47 as reached, or a full bar. Costs are shown to the nearest pound.
- **The costs are one list in one file,** in pounds a year with the date they were worked out. The table, its gold lines, the £47, the £30 and the sentence about them all come from that list, so a cost is changed in one place. The admin line has an end date and drops out by itself.

- **Leo approved this on 2026-12-22: a public version for signed-out visitors,** in place of going to sign in. Mock-up: `documentation/mockups/support-signed-out.html`.
  - Same headline, count, bar, costs and "Where it goes". The second paragraph and the badge text speak about members instead of to them.
  - No names or photos: supporters agreed to be thanked on a members' page. The names must not reach the browser either, so the page leaves `named` and `quiet` out for visitors.
  - "Sign in to support the club" comes back to this page; "Join the club" for everyone else. No payment form or Stripe key is loaded until they sign in.
  - A closing "New here?" with "See what's on" where members have the thank-you wall's band.
  - Still not in the footer, on the public home page or in the sitemap, as the app and store listings link to public pages. It's shared by email or on Instagram. Also `noindex` *(call)*.
- Until then, signed-out visitors go to sign in and come back; members who haven't confirmed their email go to that step first, as on other member pages. **Someone who's already a supporter always gets in**, so changing their email address never stops them cancelling *(call)*.
- The button opens a window over the page: our heading with the amount, and Stripe's form (card, Apple Pay or Google Pay) in the club's colours. On a phone it fills the screen. Closing it changes nothing. If the form doesn't load, the window says so, says they haven't been charged, and offers "Try again".
- **After paying:** the window closes, and the page says "Thank you. You're a supporter." If Stripe's confirmation hasn't arrived, the page asks Stripe directly instead of making them wait *(call)*.

### Once they're a supporter

The page and the profile section show the same thing:

```
You're a supporter.
Since January 2027. Your next payment of £4.99 is on 14 February.

[ Change amount ]  [ Card and payments ]
Cancel my support

Show that I'm a supporter                             [ on ]
```

- **"Change amount"** opens the same choice on our page. The new amount starts with the next payment, with nothing extra charged or refunded now *(call)*.
- **"Card and payments"** opens Stripe's own page: change card, see receipts. Cancelling there still works too.
- **"Cancel my support"** is a small link under the buttons (approved by Leo 2026-12-22, `documentation/mockups/support-cancel.html`). It opens one short step in its place: "Cancel your support?", when it ends and that they won't be charged again, then "Cancel my support" and "Keep it going". No reasons asked, no persuading.
- **Cancelling** stops the next payment; the badge stays until the end of the month already paid for. The page then says "Your support is ending." with the date, and the buttons are "Change your mind", which undoes it in one click, and "Card and payments".
- **It ends at once** if their last payment failed, because Stripe would otherwise keep trying the card, or if this month's payment hasn't been taken yet. The step says so first. Afterwards a line above the offer says it has ended and what happened to that payment.
- **A failed payment:** the badge stays while Stripe retries. The page says "Your last payment didn't go through", with one gold button, "Update your card", and "Cancel my support" under it. If every retry fails, the subscription ends and so does the badge.
- **Coming back later** works. "Since" is the start of the current run *(call)*.

### The badge
- A small gold mark with the word "Supporter": beside the name on their profile page, and the mark alone (named "Supporter" for screen readers) beside their name on the members page.
- Also beside names in the thank-you list. Only on those three website pages. Not in chat, guest lists, emails, link previews or the app *(call)*.
- It never affects the order, search or filters of the members page.
- On by default; one switch hides both the badge and the name in the thank-you list *(call)*.
- Navy and gold, in the club's style. No tailoring motifs: those belong to PinstripeHQ.
- **Icon: the crowned bow tie** (Leo, 2026-12-22), `documentation/mockups/supporter-badge.svg`: the bow tie from `public/images/Logo.svg` with a crown above it, filled in so it reads at 18px. The other options are in `documentation/mockups/supporter-badge-icons.html`.

## Rules behind it

- **Stripe is the record of who has paid.** The website keeps a copy to show the badge.
- Someone is a supporter while Stripe says their subscription is `active` or `past_due`. Any other state means no badge.
- **One subscription each.** A supporter who opens the sign-up again is sent to manage theirs. Stripe's "limit customers to one subscription" setting catches two tabs open at once.
- **Every Stripe message is checked for its signature**, then the site asks Stripe for the current state. So repeated, late or out-of-order messages do no harm.
- **Deleting an account ends the subscription first,** straight away with no further charge. This covers a member deleting their own account on the website or in the app, and an admin removing them. If Stripe can't be reached, nothing is deleted and they see "Couldn't delete your account just now. Please try again." A member with no subscription never waits on Stripe.
- **Refunds** *(changed on 2026-12-23: in the first 14 days the site refunds by itself, see `2026-12-23-support-2027-rules-design.md`)*: Leo refunds from Stripe's dashboard. Anyone who asks within 14 days of starting gets their money back in full *(call)*. Leo ends the subscription straight away at the same time, so the badge goes too: in Stripe, a refund alone doesn't end it.
- **Off by default.** Without its Stripe settings, a copy of the site has no page, no menu link and no profile section. It can be deployed before Leo is ready.
- Dev and UAT use Stripe's test mode and never take real money.

## For the builder

How to build it is yours, within these facts about the code:

- **Data:** a new `Supporter` table, one row per member: Stripe customer and subscription ids, amount in pence, status, current period end, whether it's set to cancel, since when, and whether the badge shows. The member's own row stays as it is.
- **Keep the badge out of the app:** `toPublicMember()` and `PUBLIC_MEMBER_SELECT` (`lib/publicProfile.js`) feed both the website and `/api/v1`. Don't add it there. Load it in `app/members/page.js` and `app/members/[id]/page.js`, and add a test that no `/api/v1` reply mentions it.
- **Amounts:** Stripe's "customer chooses price" works for one-off payments only, so the page asks for the amount. The server checks it (£2 to £100, whole pence) and passes it to Checkout as an inline monthly price (`price_data` with `recurring`) on one fixed product. Stripe's portal can't offer a free choice, so "Change amount" goes through our API: update the subscription item with a new inline price and no proration. Never trust an amount from the browser, or store one Stripe hasn't confirmed.
- **Page security:** the CSP has `form-action 'self'`, so a form that redirects to Stripe is blocked. Have the button ask our API for the address, then go to it. No CSP change is needed.
- **Unconfirmed email:** existing supporters need letting through in three places: the page's own check, `isOpenBeforeEmailCheck` (`lib/emailCheck.js`, used by `EmailCheckGate`), and the call that opens Stripe's cancel page. Signing up still needs a confirmed email.
- **Stripe's messages:** the "coming soon" gate in `middleware.js` answers 503 to unknown callers, so let the webhook path through. While `MAINTENANCE_MODE` is on it may fail: Stripe retries for up to three days. Read the raw body for the signature, with the async check that works on Workers.
- **Deletion:** `DELETE` in `app/api/v1/me/route.js` (website and app) and in `app/api/admin/members/[userId]/route.js`. End the subscription first: before the photos go in the member's own route, and before the member is deleted in the admin one. Also cover making a member a placeholder.
- **Paying in a window:** Stripe's embedded Checkout (`ui_mode: 'embedded_page'`) in our own `<dialog>`. Stripe's script loads only when the window opens. The security headers in `lib/securityHeaders.cjs` must let Stripe's script, frames and Apple Pay through. Apple Pay and Google Pay need each web address registered with Stripe.
- **Settings, per stage:** Stripe secret key and webhook secret as Worker secrets, the product id and publishable key as vars. Copies in 1Password.
- **Dev and UAT share one Stripe test account,** so each gets messages about the other's members. Every customer and subscription is marked with its copy of the site, and messages about another copy are ignored.
- **Copied databases:** if live data is ever copied to dev or UAT, empty the `Supporter` table there. Live Stripe ids mean nothing in test mode.
- **Privacy policy** (`lib/consentContent.js`, also shown in the app): add Stripe to "Who helps us run things", and payment records, kept six years for tax, to "How long we keep it". State it as a fact, with no invitation to pay and no link.
- **Tests:** unit tests for the supporter rules and the message handling (repeated, out of order, bad signature); unit tests for the sums (mixed amounts, one or two supporters, just under and just over the costs, a failing payment, after the admin line ends); e2e in Stripe test mode for joining with a set and a typed amount, refusing a bad amount, changing the amount, hiding the badge, cancelling and deleting an account.

## What Leo does

1. Open a Stripe account for PinstripeHQ Ltd, with the Starling business account for payouts.
2. In Stripe: set the statement name to `MANCHESTER GENTS`, the public business name to Manchester Gents and the support email to billing@manchestergents.com, turn on email receipts, and check the retry rule ends the subscription after the last failure.
3. Put the keys in 1Password (Homelab API Keys).
4. Check the current UK subscription rules (business.gov.uk or the accountant) before the mock-ups.
5. Ask the accountant, or check HMRC's guidance, whether anything needs reporting beyond normal sales.

The bank statement says `MANCHESTER GENTS` (Leo, 2026-12-22; it was going to be `PINSTRIPEHQ`). The payment still goes to PinstripeHQ Ltd, and the page says so. Anything about someone's subscription goes to billing@manchestergents.com; hello@ stays for the rest.

## Going live

1. On launch day, 1 January 2027 (Leo, 2026-12-22; it was going to wait for the store reviews). See `2026-12-22-welcome-back-design.md`.
2. Rules check, mock-ups, then dev, then UAT in test mode.
3. Production with live keys. Leo subscribes first, checks the badge, then cancels and refunds himself.
4. Tell members on Instagram and at the February night. **No email at first** *(call)*: the site's announcement tool also posts in the community chat and notifies phones, which would put this in the app, and it leaves app users out of its emails. An email-only send can follow if too few people hear about it.

Checked by a separate reviewer on 2026-12-22; its three questions are answered above.
