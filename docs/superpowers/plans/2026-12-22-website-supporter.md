# Website supporter subscription Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Members can chip in monthly on the website (£4.99 or their own amount), get a badge there, and change or stop it themselves.

**Architecture:** Stripe holds the subscriptions and takes the cards in its own form, in a window over our page (changed 2026-12-22, approved by Leo). The site keeps one `Supporter` row per member, always rewritten from what Stripe says now, never from what a message or browser claims. Everything lives in `lib/support/`, `app/api/support/`, `components/support/` and `app/support-the-club/`, with small hooks in the member, profile, menu and deletion code.

**Tech Stack:** Next.js 15 App Router on Cloudflare Workers (OpenNext), React 19, Prisma 6 / Postgres, `stripe` 23.x (API `2026-12-16.endive`), `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-22-website-supporter-design.md`, with the approved page in `documentation/mockups/support-the-club.html` and the approved payment window in `documentation/mockups/support-window.html`. Read both before any task. For wording and layout, the mock-up wins.

## Global Constraints

- Work on branch `dev`, no new branches. One commit per task, ending `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Don't push.
- **Gates (stop and ask Leo each time):** any migration on a real database, any deploy, adding Worker secrets, anything on production. Leo opens the Stripe account, accepts its terms and enters bank details himself.
- Never put a key in code, commits, logs or chat. Keys live in 1Password (Homelab API Keys).
- **Never in the app:** no `/api/v1` reply, screen, notification or email mentions supporters or paying. `/api/support/*` refuses app sign-ins. The privacy policy is the one exception: a plain fact, no link.
- Supporters get nothing but the badge: it never affects order, search, filters or places.
- Never write "donate", "donation", "charity appeal" or "pay back". Say "chip in" or "support".
- UK English, sentence case, no all-caps labels, no arrows on buttons. Never show one member's amount to another.
- The page's small print says the bank statement will read MANCHESTER GENTS, and refunds go through billing@manchestergents.com. hello@ stays for anything that isn't about a subscription.
- Amounts are whole pence. £4.99 by default; £3, £4.99, £10 or other; least £2, most £100. Card fee: 2.2% plus 20p.
- A supporter is someone whose subscription is `active` or `past_due`. Only `active` ones count towards the money.
- Reuse the site's parts (`Button`, `Section`, `SettingRow`, `Switch`, `Field`, `FormMessage`, `Avatar`, `PageShell`, `NavBar`, `Footer`) and `--night-*` colours. Badge art comes from `documentation/mockups/supporter-badge.svg`, never redrawn.
- Unit tests: `npm run test:unit` (everything) or `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test test/<file>` (one file). `test/undefinedNames.test.mjs` must stay green.

## Review Focus

1. **Someone pays on a Stripe page left open after their account was deleted.** They must not keep being charged: the subscription is cancelled at once and logged so Leo can refund it. (Tasks 3 and 4)
2. **Dev and UAT share one Stripe test account,** so each hears about the other's members. A message about another copy's member is ignored, never cancelled. (Task 4)
3. **Three supporters, but one payment is failing.** The total would then show what two people give, so it hides below three *paying* supporters. (Task 1)
4. **The Stripe customer was deleted in Stripe's dashboard.** Chipping in again makes a new one instead of failing for good. (Task 3)
5. **A supporter changes their email address.** Stripe's receipts go to the new one once it's confirmed. (Task 5)

## Files

| File | Job |
|---|---|
| `lib/support/money.js` | Amount limits, reading a typed amount, fees, the total (browser-safe) |
| `lib/support/costs.js` | The one list of running costs (browser-safe) |
| `lib/support/config.js` | Is it switched on, which copy of the site is this |
| `lib/support/rules.js` | Stripe's subscription turned into our row, and what a member sees (pure) |
| `lib/support/stripe.js` | The only file that imports `stripe` |
| `lib/support/service.js` | Start, sync, change, manage, show or hide, end |
| `lib/support/members.js` | Reads for pages: my support, badges, the wall and total |
| `app/api/support/route.js`, `portal/route.js`, `webhook/route.js` | The browser's calls and Stripe's messages |
| `components/support/*` | Badge, amount choice, offer, supporter panel, emblem |
| `app/support-the-club/page.js`, `page.module.css` | The page |

---

### Task 1: The sums and the costs

**Files:** Create `lib/support/money.js`, `lib/support/costs.js`. Test: `test/supportMoney.test.mjs`.

**Interfaces — Produces:**
- `USUAL = 499`, `LEAST = 200`, `MOST = 10000`, `CHOICES = [300, 499, 1000]`, `FEWEST = 3`
- `parseAmount(text: string): number | null` (pence, or null if it isn't a valid amount in range)
- `cash(pence): string` (`£4.99`, `£10`, `£7.50`)
- `netPence(pence): number` (unrounded)
- `supportSummary({ count, paying: number[], running: number }): { count, showTotal, covered, fraction, line }`. `count` is everyone; `paying` is the active amounts; `fraction` is how much of the bar is solid gold (0 to 1).
- `runningCosts(now?: Date): { rows: [{ name, what, pounds, part }], pence, pounds, laterPounds, firstYear, checked }`. `pence` is a month, unrounded; `part` is the row's size against the biggest row.

- [ ] **Step 1: Write the failing tests**

```js
test('typed amounts', () => {
  for (const [text, pence] of [['5', 500], ['£7.50', 750], [' 7.5 ', 750], ['4.99', 499], ['2', 200], ['100', 10000]]) assert.equal(parseAmount(text), pence, text);
  for (const text of ['', '1.99', '100.01', '7.505', '7,50', '1e2', '-5', 'five', '0x10', null]) assert.equal(parseAmount(text), null, String(text));
});
test('cash', () => assert.deepEqual([499, 1000, 750].map(cash), ['£4.99', '£10', '£7.50']));
test('fees', () => assert.deepEqual([200, 300, 499, 1000].map((p) => Math.round(netPence(p))), [176, 273, 468, 958]));

const during = runningCosts(new Date('2027-06-01'));
const after = runningCosts(new Date('2028-02-02'));
test('costs add up, and the admin line drops out by itself', () => {
  assert.deepEqual(during.rows.map((r) => r.pounds), [11, 8, 7, 4, 17]);
  assert.deepEqual([during.pounds, during.laterPounds, during.firstYear], [47, 30, true]);
  assert.deepEqual([after.rows.length, after.pounds, after.firstYear], [4, 30, false]);
});

const sum = (paying, count = paying.length) => supportSummary({ count, paying, running: during.pence });
test('the total is the real mix of amounts', () => {
  assert.equal(sum([499, 300, 1000, 200]).line, 'Together that’s about £19 of the £47 a month it costs to run.');
  assert.equal(sum([499, 300, 1000, 200, 499, 500, 499, 750, 300, 499, 600, 499]).line, 'That covers the £47 a month it costs to run. The other £11 goes on extras for the club.');
});
test('just under never reads as reached; just over leaves out “the other £0”', () => {
  assert.match(sum([...Array(9).fill(499), 478]).line, /about £46 of the £47/);
  assert.equal(sum(Array(10).fill(499)).line, 'That covers the £47 a month it costs to run.');
});
test('fewer than three paying: no total', () => {
  for (const s of [sum([]), sum([750]), sum([750, 499]), sum([750, 499], 3)]) {
    assert.equal(s.showTotal, false);
    assert.equal(s.line, 'It costs about £47 a month to run.');
  }
});
```

- [ ] **Step 2: Run them.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** `parseAmount` accepts only `/^£?\s*\d+(\.\d{1,2})?$/` after trimming and works in whole pence without float drift. Under the target, the figure shown is `min(round(total), round(running) - 1)`. `fraction` is `total / running` when under and `running / total` when covered. Costs in pence a year, with names and descriptions copied from the mock-up's `COSTS`: `13545`, `9700`, `7900`, `5039`, and admin `19838` with `ends: '2028-02-01'`. `checked: 'December 2026'`.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `Supporters: the sums and the running costs`

---

### Task 2: The table, the switch and the rules

**Files:** Modify `prisma/schema.prisma`, `test/helpers/site.mjs`. Create `prisma/migrations/20261223090000_supporters/migration.sql`, `lib/support/config.js`, `lib/support/rules.js`, `lib/support/members.js`. Modify `lib/memberWall.js` (export `byName`). Test: `test/supportRules.test.mjs`.

**Interfaces — Produces:**

```prisma
// A member who chips in on the website (lib/support). Stripe is the record;
// this is a copy, for the badge and the total. Never sent to the app.
model Supporter {
  userId           String    @id
  user             User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  stripeCustomerId String    @unique
  subscriptionId   String?   @unique
  status           String? // Stripe's own word; null until they first pay
  amountPence      Int?
  since            DateTime?
  paidUntil        DateTime?
  endsAt           DateTime? // set once they've cancelled
  shown            Boolean   @default(true)
  checkoutAt       DateTime? // when they last opened Stripe's page to join
  createdAt        DateTime  @default(now())
  updatedAt        DateTime  @updatedAt

  @@index([status])
}
```

- `config.js`: `siteOrigin(): string` and `supportStage(): 'dev' | 'uat' | 'prod'`, both from `NEXTAUTH_URL` (with `stageFromHost`); `isSupportOpen(): boolean`
- `rules.js`: `isSupporter(row): boolean`; `pickSubscription(subs)`; `rowFromSubscription(sub): { subscriptionId, status, amountPence, since, paidUntil, endsAt }`; `supportView(row): { state: 'active' | 'failed' | 'ending', amountPence, since, nextPayment, endsAt, shown } | null` (dates as ISO strings)
- `members.js`: `getSupport(userId): Promise<supportView | null>`; `shownSupporterIds(userIds): Promise<Set<string>>`; `supportBoard(now?): Promise<{ count, named: [{ id, name, avatarUrl }], quiet, summary, costs }>`

- [ ] **Step 1: Teach the test database** `supporter`: add the table to `db` and `reset()`, and `upsert`, `delete` and an `in` filter to `table()`.
- [ ] **Step 2: Write the failing tests**

```js
// sub(): { id: 'sub_1', status: 'active', start_date: JAN14, cancel_at: null, cancel_at_period_end: false,
//          items: { data: [{ id: 'si_1', current_period_end: FEB14, price: { unit_amount: 750 } }] } }
test('open only with all three settings, and only with the right kind of key', () => {
  // dev + sk_test_ → true; dev + sk_live_ → false; dev + rk_live_ → false; prod + sk_live_ → true; prod + sk_test_ → false; any one missing → false
});
test('who counts as a supporter', () => {
  for (const [status, yes] of [['active', true], ['past_due', true], ['canceled', false], ['unpaid', false], ['incomplete', false], [null, false]]) assert.equal(isSupporter({ status }), yes);
});
test('the row comes from Stripe’s subscription', () => {
  assert.deepEqual(rowFromSubscription(sub()), { subscriptionId: 'sub_1', status: 'active', amountPence: 750, since: new Date(JAN14 * 1000), paidUntil: new Date(FEB14 * 1000), endsAt: null });
});
test('cancelled either way Stripe records it', () => {
  assert.deepEqual(rowFromSubscription(sub({ cancel_at_period_end: true })).endsAt, new Date(FEB14 * 1000));
  assert.deepEqual(rowFromSubscription(sub({ cancel_at: FEB14 })).endsAt, new Date(FEB14 * 1000));
});
test('two subscriptions: the oldest live one; none live: the newest', () => { /* ids asserted for both orders of input */ });
test('what they see', () => {
  // active → state 'active', nextPayment FEB14; past_due → 'failed', nextPayment null; endsAt set → 'ending', nextPayment null; canceled → null
});
test('the board: hidden supporters count but aren’t named; names A to Z whatever photos they have; placeholders left out', async () => {
  // Zed (photo), Adeel (no photo), Ben (shown: false), a canceled row, a past_due row (Cal)
  // → count 4, named ['Adeel', 'Cal', 'Zed'], quiet 1, and summary.showTotal true (three paying)
});
test('badges: only shown, live supporters; nobody at all when support is off', async () => { /* Set contents */ });
```

- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Write the schema, the migration** (SQL in the style of `20261222120000_email_verification`, creating only this table, its two unique indexes, the status index and the foreign key) and run `npx prisma generate && npx prisma validate`. Expected: valid. Don't apply it to any database.
- [ ] **Step 5: Implement the three files.** Keys count as live by `/^(sk|rk)_live_/`; a wrong kind of key also logs one `console.error` without the key. `members.js` reads members with `PUBLIC_MEMBER_SELECT` and `isPlaceholder: false`, names them with `wallNames`, and sorts with `byName` (not `sortWall`, which puts photos first).
- [ ] **Step 6: Run** the new tests and `npm run test:unit`. Expected: PASS.
- [ ] **Step 7: Commit** `Supporters: the table, the switch and who counts`

---

### Task 3: Talking to Stripe

**Files:** Create `lib/support/stripe.js`, `lib/support/service.js`. Modify `package.json` (`stripe` at exactly `23.4.0`), `test/helpers/site.mjs`. Test: `test/supportService.test.mjs`.

**Interfaces — Consumes:** Tasks 1 and 2. **Produces:**
- `stripe.js`: `getStripe()` (`new Stripe(key, { httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 2, timeout: 10000 })`, made per call); `readEvent(rawBody, signature): Promise<event>` (`constructEventAsync` with `Stripe.createSubtleCryptoProvider()`, which Workers needs)
- `service.js`:
  - `class SupportError extends Error { status, code }`
  - `startSupport({ id, email }, amountPence): Promise<{ url }>`
  - `syncMember(userId): Promise<row | null>`
  - `changeAmount(userId, amountPence): Promise<supportView>`
  - `openPortal(userId): Promise<{ url }>`
  - `setShown(userId, shown): Promise<supportView>`
  - `endSupport(userId): Promise<void>` (throws if Stripe can't confirm)
  - `updateSupporterEmail(userId): Promise<void>` (never throws)

- [ ] **Step 1: Add a stand-in** for `lib/support/stripe.js` in `site.mjs`: `getStripe` returns `globalThis.__site.stripe`, an in-memory fake with `customers.create/update`, `checkout.sessions.create/list/expire`, `subscriptions.list/update/cancel` and `billingPortal.sessions.create`. It records every call, and `stripe.fail = error` makes the next calls throw. Reset it in `reset()`.
- [ ] **Step 2: Write the failing tests**, one per line, each asserting the recorded calls and the row:
  - `starting: makes a customer once, then a monthly Checkout for exactly the amount` (`unit_amount: 750`, `currency: 'gbp'`, `recurring: { interval: 'month' }`, metadata `{ userId, stage }` on the customer and the subscription; the second start reuses the customer)
  - `starting twice: the first Stripe page is closed before the second opens`
  - `starting when already a supporter: 409 'already_supporter', no Checkout`, including when only Stripe knows (row says null, `subscriptions.list` returns an active one: the row is corrected)
  - `the customer was deleted in Stripe: a new one is made and saved` (error `code: 'resource_missing'`)
  - `an amount outside £2 to £100, or not whole pence, is refused before Stripe is called`
  - `sync writes what Stripe says now; twice gives the same row; keeps shown: false`
  - `changing the amount: same subscription item, new price, no proration, row from Stripe’s reply`
  - `changing the amount while it’s ending: 409, nothing sent`
  - `the portal comes back to the support page`
  - `ending: closes open Stripe pages first, then cancels every live subscription now, with no last charge or credit`
  - `ending: never asks Stripe for a member with no row, or with nothing live and no page opened in the last hour`
  - `ending: Stripe can’t be reached → throws, row unchanged`
  - `ending: already gone at Stripe counts as ended`
- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement `service.js`.** The Checkout call, exactly:

```js
stripe.checkout.sessions.create({
  mode: 'subscription',
  customer,
  allowed_payment_method_types: ['card'], // cards, with Apple Pay and Google Pay
  locale: 'en-GB',
  line_items: [{ quantity: 1, price_data: { currency: 'gbp', product: process.env.STRIPE_PRODUCT_ID, recurring: { interval: 'month' }, unit_amount: amountPence } }],
  subscription_data: { metadata: { userId, stage: supportStage() } },
  expires_at: Math.floor(Date.now() / 1000) + 31 * 60, // Stripe's shortest is 30 minutes
  success_url: `${siteOrigin()}/support-the-club?thanks=1`,
  cancel_url: `${siteOrigin()}/support-the-club`
});
```

  - Customer: idempotency key `mg-${stage}-customer-${userId}-${oldCustomerId || 'new'}`. Set `checkoutAt` before opening Checkout.
  - `syncMember`: `subscriptions.list({ customer, status: 'all', limit: 100 })`, then `pickSubscription`. More than one live: `console.error` with the ids.
  - `changeAmount`: `subscriptions.update(id, { items: [{ id: itemId, quantity: 1, price_data }], proration_behavior: 'none' })`, reading the item id from Stripe first.
  - `endSupport`: expire the open Checkout pages, then `subscriptions.cancel(id, { invoice_now: false, prorate: false })` for each one not already `canceled` or `incomplete_expired`.
  - Portal return address: `/support-the-club?back=1`.
- [ ] **Step 5: Run** the tests, then `npm run test:unit`. Expected: PASS.
- [ ] **Step 6: Commit** `Supporters: joining, changing, managing and ending through Stripe`

---

### Task 4: The site's calls and Stripe's messages

**Files:** Create `app/api/support/route.js`, `app/api/support/portal/route.js`, `app/api/support/webhook/route.js`. Modify `lib/support/service.js`, `lib/support/config.js`, `middleware.js` (the `isComingSoonPublicPath` list). Test: `test/supportApi.test.mjs`, `test/supportService.test.mjs`, `test/supportRules.test.mjs`, `test/middleware.test.mjs`.

**Interfaces — Consumes:** Task 3. **Produces:**
- `startSupport` now returns `{ clientSecret }`, for Stripe's form in our window (Task 3 built it returning `{ url }`)
- `publishableKey(): string` in `config.js`
- `POST /api/support` `{ amountPence }` → `{ clientSecret }`; needs a confirmed email
- `PATCH /api/support` `{ amountPence }` or `{ shown }` → `{ support: supportView }`
- `POST /api/support/portal` → `{ url }`
- `POST /api/support/webhook` → 200, 400 (bad signature), 404 (support off) or 500 (so Stripe tries again)
- `handleEvent(event): Promise<'synced' | 'ended' | 'ignored'>` in `service.js`

- [ ] **Step 1: Move `startSupport` to the window,** tests first. In the Checkout call, `success_url` and `cancel_url` go (Stripe refuses both here), and these come in:

```js
  ui_mode: 'embedded_page',
  redirect_on_completion: 'if_required', // a card stays in the window; a bank page comes back here
  return_url: `${siteOrigin()}/support-the-club?thanks=1`,
  branding_settings: { display_name: 'Manchester Gents', background_color: '#f7f4ed', button_color: '#ffd460', font_family: 'inter', border_style: 'pill' },
```

  Support needs a fourth setting, `STRIPE_PUBLISHABLE_KEY`: off without it, and off unless it's `pk_live_` on production and `pk_test_` elsewhere, like the secret key.
- [ ] **Step 2: Write the failing tests for the calls**
  - `signed out: 401; signed in through the app: 404; support off: 404` (all three browser calls)
  - `an unconfirmed email can’t join, but a supporter with one can still change, hide and manage` (403 `email_unverified`, then 200s)
  - `bad amounts: 400 with words` for `199`, `10001`, `499.5`, `"499"`: `Enter an amount from £2 to £100, like 6 or 7.50.`
  - `Stripe down: 503 “Couldn’t reach Stripe just now. Please try again.”`, with nothing of Stripe's own error in the reply
  - `a bad or missing signature: 400, nothing read or changed` (use the real `readEvent` with a made-up secret; sign the good case with `stripe.webhooks.generateTestHeaderStringAsync`)
  - `the same message twice, or an old one after a new one: the row ends up as Stripe says now`
  - `another copy’s member: ignored` (no row, `metadata.stage: 'uat'` on dev → `'ignored'`, `cancel` not called)
  - `our member, but their account is gone: cancelled at once and logged` (no row, our stage, live → `'ended'`)
  - `our member, still here, but the message’s customer isn’t the one on their row: nothing live on their row → take this customer and sync; theirs is live too → leave both, log for Leo` (never cancelled)
  - `middleware: Stripe’s messages get through “coming soon”; other support calls don’t`
- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.** Wrap the browser calls in `v1()` and refuse `user.via !== 'web'`. Limit `POST /api/support` with `isRateLimited(request, 'RL_UPLOAD', 'support:' + user.id, { perIp: false })`. The webhook isn't wrapped: it reads `await request.text()` and acts on `checkout.session.completed` and `customer.subscription.created`, `.updated` and `.deleted`. It finds the row by the event's `customer` and calls `syncMember`; the event's own details are used only when there's no row, and then only from a `customer.subscription.*` event, whose metadata says whose it is. A Checkout message with no row is ignored. Middleware gets exactly `pathname === '/api/support/webhook'`.
- [ ] **Step 5: Run** the tests, then `npm run test:unit`. Expected: PASS.
- [ ] **Step 6: Commit** `Supporters: the page's calls and Stripe's messages`

---

### Task 5: Leaving the club ends the payments

**Files:** Modify `app/api/v1/me/route.js` (DELETE), `app/api/admin/members/[userId]/route.js` (DELETE and PATCH), `lib/emailVerification.js` (`confirmEmail`). Test: `test/supportLeaving.test.mjs`.

**Interfaces — Consumes:** `endSupport`, `updateSupporterEmail`.

- [ ] **Step 1: Write the failing tests** (keep an ordered log of what was called)
  - `deleting your own account: payments end, then photos, then the account`
  - `Stripe down: 503 “Couldn’t delete your account just now. Please try again.”; photos and account still there`
  - `wrong password, or the only admin: Stripe isn’t touched`
  - `an admin removing a member: payments end first; Stripe down → 503 “Couldn’t remove this member just now. Please try again.”, member still there`
  - `made a placeholder: payments end first; Stripe down → 503, still not a placeholder`
  - `no support row: all three work with Stripe down`
  - `a new email, once confirmed or set by an admin, reaches Stripe; Stripe down doesn’t stop the change`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** In the member's own route, `endSupport` goes after the password and only-admin checks. In PATCH it runs only when `isPlaceholder` is being set to true. The app's error replies are the same words, with nothing about payments.
- [ ] **Step 4: Run** the tests, then `npm run test:unit`. Expected: PASS.
- [ ] **Step 5: Commit** `Supporters: leaving the club ends the payments first`

---

### Task 12: Cancelling on our own page (runs after Task 5)

Added 2026-12-22: Leo approved cancelling, and changing your mind, on the support page. This is the server side. Its look is in Task 7, once Leo has approved `documentation/mockups/support-cancel.html`.

**Files:** Modify `lib/support/service.js`, `app/api/support/route.js`, `app/api/support/webhook/route.js`, `lib/support/api.js` (one comment), `test/helpers/site.mjs`. Test: `test/supportService.test.mjs`, `test/supportApi.test.mjs`.

**Interfaces — Produces:**
- `cancelSupport(userId): Promise<supportView | null>` (null when it ended at once)
- `resumeSupport(userId): Promise<supportView>`
- `PATCH /api/support` takes exactly one of `amountPence`, `shown` or `ending`. `{ ending: true }` cancels, `{ ending: false }` undoes it. Reply: `{ support: supportView | null }`

- [ ] **Step 1: Write the failing tests**
  - `cancelling: ends with the period they've paid for` (`subscriptions.update(id, { cancel_at_period_end: true })`, row and view from the reply, state 'ending')
  - `cancelling with a failed payment: ends at once, so Stripe stops trying the card` (`past_due` → `subscriptions.cancel(id, { invoice_now: false, prorate: false })`, view null)
  - `cancelling covers every live subscription, if there are two`
  - `cancelling twice: nothing more is sent, same answer`
  - `changing their mind clears whichever way Stripe recorded it`: `cancel_at_period_end: true` → send only `{ cancel_at_period_end: false }`, even though Stripe fills in `cancel_at` as well; only `cancel_at` set → send only `{ cancel_at: '' }`
  - `changing their mind when it isn't ending: nothing sent; when it's already over: 409 'not_supporter'`
  - `Stripe down: 503, row unchanged` for both
  - `an unconfirmed email can still cancel and change their mind; the app can't`
  - `a placeholder can't start paying` (403, no Stripe call), but can still cancel
  - `two messages at once: the row ends up as Stripe says now` (the first listing is older than the second, and its write lands last)
  - `a message for a member deleted while it's being handled: fails, so Stripe sends it again`
  - `a bad signature leaves one line in the log, with nothing from the message in it`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Decide from what Stripe says now, never from our row or the browser. For two messages at once: after writing the row, list again and write again if the answer changed, at most three times.
- [ ] **Step 4: Run** the tests, then `npm run test:unit`. Expected: PASS.
- [ ] **Step 5: Commit** `Supporters: cancelling and changing your mind on our page`

---

### Task 6: The badge

**Files:** Create `components/support/SupporterBadge.js`, `SupporterBadge.module.css`. Modify `app/members/page.js`, `app/members/[id]/page.js`, `app/members/members.module.css`. Test: `test/supportBadge.test.mjs`.

**Interfaces — Consumes:** `shownSupporterIds`. **Produces:** `<SupporterBadge withWord={boolean} />`: the mark in `currentColor` at 18px. With the word it's a gold-ringed pill reading "Supporter"; without, the mark carries the accessible name "Supporter".

- [ ] **Step 1: Write the failing tests**
  - `members page: the mark beside a supporter; none beside a hidden or past one; the order is the same with and without supporters`
  - `a member’s page: the mark and the word beside the name, your own page included`
  - `the app never hears about it`: with a supporter in the database, `GET /api/v1/me`, `/api/v1/members`, `/api/v1/members/[userId]` and `/api/v1/events/[eventId]` contain no `/support/i`; and no file in `app/api/v1` or `lib/publicProfile.js` imports from `lib/support` except `app/api/v1/me/route.js`, which imports only `endSupport`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Both pages ask `shownSupporterIds` for the members on screen, after sorting. Copy the paths from `supporter-badge.svg`. The wall's name keeps its ellipsis when long; the mark never gets cut off.
- [ ] **Step 4: Run** the tests, then `npm run test:unit`. Expected: PASS.
- [ ] **Step 5: Commit** `Supporters: the crowned bow tie on the members pages`

---

### Task 7: The support page

**Files:** Create `app/support-the-club/page.js`, `page.module.css`, `components/support/AmountPicker.js`, `SupportOffer.js`, `PayWindow.js`, `SupporterPanel.js`, `SupportEmblem.js` and one `support.module.css` for them. Modify `lib/emailCheck.js` (`OPEN_PATH`), `lib/securityHeaders.cjs`, `public/_headers`, `middleware.js`. Test: `test/supportPage.test.mjs`, `test/securityHeaders.test.mjs`.

**Interfaces — Consumes:** `supportBoard`, `getSupport`, `syncMember`, Task 4's calls, `<SupporterBadge>`. **Produces:**
- `<AmountPicker start={pence} onChange={(pence | null) => void} error={string} />`
- `<SupportOffer publishableKey={string} />`
- `<PayWindow amountPence publishableKey onClose />`
- `<SupporterPanel support={supportView} name avatarUrl />`, used again in Task 8

- [ ] **Step 1: Write the failing tests** (render the page as `test/unconfirmedPages.test.mjs` does)
  - `support off: not found. Signed out: sent to sign in and back. Unconfirmed: sent to confirm, unless already a supporter`
  - `not a supporter: the ask, the £4.99 button, the other amounts closed`
  - `a supporter: the thank-you, never the ask; next payment “£7.50 is on 14 February”`
  - `cancelled: “It ends on 14 February…”, no “Change amount”, button “Change your mind”`
  - `failed payment: “Your last payment didn’t go through.” and “Update your card”`
  - `?thanks=1 and ?back=1 ask Stripe first; ?thanks=1 with nothing paid yet says “We haven’t heard from Stripe yet. If you’ve just paid, refresh this page in a minute.”; Stripe down still shows the page`
  - `one supporter: “1 member supports the club”, no bar, no total; none: “Supporting the club”, no thank-you section`
  - `no amount but your own is anywhere in what’s sent to the browser`
  - `the security headers let Stripe’s form through only when support is on, and Apple Pay on our own pages; everything else in them is unchanged`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Build it from the mock-up:** copy, order, sizes and phone layout as they are, minus the "Mock-up, show" bar. The window, and the page's changed small print ("Stripe takes the payment, and we never see your card details."), come from `support-window.html`. Replace sample names with the real board. Decisions the mock-up can't show:
  - Lights: `bokeh.c3` with `--night-bokeh: 1.35px` (0.8px on a phone), not a copy of the gradients. Emblem paths from `public/images/Logo.svg`, crown from the badge.
  - The page passes `<SupportOffer>` nothing about other members. The wall uses `<Avatar shape="portrait">`, each linking to `/members/<id>`.
  - **The window.** A `<dialog>` with our heading, close button, loading and "didn't load" states; Stripe's form goes in the cream part, which the mock-up only sketches. Load `https://js.stripe.com/endive/stripe.js` when the window first opens, never before (it sets cookies), and never bundle it. Then `stripe.createEmbeddedCheckoutPage({ fetchClientSecret, onComplete })`, `mount()`, and `destroy()` before closing or trying again. `onComplete` goes to `/support-the-club?thanks=1`, the same way back as from a bank's page. A 409 `already_supporter` reloads the page. If the script, our call or the form takes over 20 seconds or fails, show "didn't load". Each opening asks for a new Checkout with the chosen amount.
  - **Security headers.** When `STRIPE_PUBLISHABLE_KEY` is set, on every page (someone may arrive by a link inside the site, which keeps the first page's rules): `script-src` and `frame-src` gain `https://js.stripe.com https://*.js.stripe.com`, `frame-src` also `https://hooks.stripe.com https://checkout.stripe.com`, `connect-src` `https://api.stripe.com https://checkout.stripe.com`, `img-src` `https://*.stripe.com`. `payment=()` becomes `payment=(self "https://js.stripe.com" "https://checkout.stripe.com")` everywhere, `public/_headers` included.
  - Cancelling and "Change your mind" happen on this page (Task 12), looking as in `support-cancel.html`. "Card and payments" and "Update your card" open Stripe's page with `window.location.assign(url)`: disabled and "Opening Stripe…" while waiting, and enabled again if they come back with the Back button (`pageshow`).
  - The crown drops only with `?thanks=1` and a live subscription; then `history.replaceState` removes the query, so a refresh doesn't replay it. Reduced motion: no movement.
  - Dates are London time. `metadata.title`: `Support the club | Manchester Gents`. Don't add it to the sitemap or footer.
  - `OPEN_PATH` gains `support-the-club`; the page does its own check, as above.
- [ ] **Step 4: Run** the tests, then `npm run test:unit` and `npm run lint`. Expected: PASS.
- [ ] **Step 5: Look at it** beside the mock-up at 1280 and 375 wide, by keyboard only, and with reduced motion: no sideways scroll, no console errors. This needs Task 10's keys; until then use the rendered HTML and CSS.
- [ ] **Step 6: Commit** `Supporters: the support page`

---

### Task 13: Cancelling just after a renewal (runs after Task 7)

Added 2026-12-22. Leo decided both: "Stop that payment too" and "Refund automatically". This is the server side; the words are in `documentation/mockups/support-cancel.html`, still waiting for his yes.

Tried in the sandbox with test clocks: Stripe takes a renewal's payment about an hour after the month turns. `cancel_at_period_end` in that hour doesn't stop it. `subscriptions.cancel(id, { invoice_now: false, prorate: false })` does: the invoice stays a draft for good. Not tried: a payment in progress at that moment, and refunds.

**Files:** Create `lib/support/renewal.js`. Modify `lib/support/service.js`, `app/api/support/route.js`, `test/helpers/site.mjs`. Test: `test/supportRenewal.test.mjs`, and the cancelling tests in `test/supportService.test.mjs` and `test/supportApi.test.mjs`.

**Interfaces — Produces:**
- `PATCH /api/support` `{ ending: true, now: boolean }`. `now` says which words they agreed to: true for "ends today", false for "ends on…". `now` must be a boolean with `ending: true`, and is refused with anything else (400).
- `cancelSupport(userId, { now }): Promise<{ support: supportView | null, payment: 'stopped' | 'refunded' | 'refund_due' | 'refund_failed' | null }>`; the PATCH reply is the same object. `payment` is null unless this was a renewal's first hour.
- When `now` doesn't match what would happen: 409, nothing done at Stripe, code `ends_now_renewal`, `ends_now_failed` or `ends_later`, so the page can show the right words and ask again.
- `lib/support/renewal.js`: `unpaidRenewal(stripe, sub)`, `cancelRenewal(stripe, sub)`, `settleRenewal(stripe, subscriptionId)`

- [ ] **Step 1: Write the failing tests**
  - `in a renewal's first hour, cancelling ends it at once and the payment isn't taken`: invoice `draft`, `billing_reason: 'subscription_cycle'` → `subscriptions.cancel` with the note, `{ support: null, payment: 'stopped' }`, row `canceled`, badge gone
  - `at any other time, it ends with the period they've paid for, as before` (no draft or open renewal invoice → `payment: null`)
  - `nobody agrees to one thing and gets another`: each of the three 409s, and no Stripe call that changes anything
  - `the payment went through as they cancelled: refunded in full, once`: invoice `paid` when read after → one `refunds.create({ payment_intent, metadata }, { idempotencyKey: 'mg-<stage>-refund-<invoice id>' })`, no amount, `'refunded'`
  - `the payment is still going through: 'refund_due', and Stripe's message about it does the refund`
  - `Stripe stopped answering after the cancel: 'refund_due', and the message about the cancellation does the refund`
  - `the same message twice, or both messages: refunded once` (`charge_already_refunded` counts as done)
  - `Stripe refuses the refund: 'refund_failed', a line in the log, and the admins are told`; the same for a `refund.failed` message about one of ours
  - `Stripe can't be reached for the refund during a message: it throws, so Stripe sends it again`
  - `never refunded`: cancelled later in the month; cancelled after a failed payment; account deleted; ended in the dashboard; a first payment; another stage's subscription
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - A renewal being paid: an `active` subscription with an invoice from `invoices.list({ subscription })` that has `billing_reason: 'subscription_cycle'` and status `draft` or `open`. Asked of Stripe when they confirm, never remembered.
  - The note is one constant in `cancellation_details.comment`, sent in the same call as the cancel, so a subscription carries it only if that call ended it. `settleRenewal` refunds only when the subscription is `canceled`, has the note and our stage, and its `latest_invoice` is a paid renewal. Nothing about it is kept in our database.
  - The payment to refund: `invoicePayments.list({ invoice, status: 'paid' })` → `payment.payment_intent`.
  - `handleEvent` also acts on `invoice.paid` (subscription in `parent.subscription_details`), `customer.subscription.deleted` (after bringing the row up to date) and `refund.failed`.
  - Tell admins with `notifyAdmins` (`lib/adminAlerts.js`): "Refund didn't go through", with no amount and no name in the log line.
  - `endSupport` stays as it is: whether deleting an account refunds too is Leo's to decide.
- [ ] **Step 4: Run** the tests, then `npm run test:unit` and `npm run lint`. Expected: PASS.
- [ ] **Step 5: Commit** `Supporters: cancelling just after a renewal stops that payment`

---

### Task 8: The menu and the profile

**Files:** Modify `lib/auth.js` (`session` callback), `components/NavBar.js`, `app/profile/page.js`. Create `components/profile/SupportSection.js`. Test: `test/supportPlaces.test.mjs`.

**Interfaces — Consumes:** `isSupportOpen`, `getSupport`, `<SupporterPanel>`. **Produces:** `session.supportOpen: boolean`.

- [ ] **Step 1: Write the failing tests**
  - `the menu has “Support the club” under “Profile and settings” only when support is on, and never signed out`
  - `the profile section sits above “Your account”; a supporter sees the panel, anyone else one line and a link; nothing when support is off`
  - `the sitemap, footer, home page and public pages don’t mention it`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Section `id="supporting"`, title "Supporting the club". For non-supporters: "It’s optional, and nothing changes if you’d rather not." with a `line` button "Support the club".
- [ ] **Step 4: Run** the tests, then `npm run test:unit`. Expected: PASS.
- [ ] **Step 5: Commit** `Supporters: in your menu and on your profile`

---

### Task 9: Privacy policy, settings and notes

**Files:** Modify `lib/consentContent.js`, `.env.example`, `wrangler.jsonc` (comment and vars), `scripts/cf.sh` only if needed, `documentation/ENVIRONMENTS.md`, `documentation/data-model.md`. Test: `test/supportPolicy.test.mjs`.

- [ ] **Step 1: Write the failing test:** the policy names Stripe and "six years", and neither those lines nor anything else in the policy says "chip in", "subscribe" or "support the club".
- [ ] **Step 2: Implement.** "Who helps us run things" gains `'Stripe (card payments made on the website; it holds the card details, we never see them; Ireland and USA)'`; check the countries against Stripe's own privacy terms first. "How long we keep it" gains `['Records of payments made on the website', 'Six years, for tax. Card details are never stored by us.']`. The cookies section gains one sentence: the payment window on the website uses Stripe's own cookies, to prevent fraud. Update both dates. Leo checks this wording.
- [ ] **Step 3: Document** `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` (Worker secrets) and `STRIPE_PRODUCT_ID` and `STRIPE_PUBLISHABLE_KEY` (vars), that support is off without all four, that test keys work only on dev and UAT and live keys only on production, and that `Supporter` must be emptied in any copy of live data.
- [ ] **Step 4: Run** `npm run test:unit`. Expected: PASS.
- [ ] **Step 5: Commit** `Supporters: privacy policy and settings`

---

### Task 14: The cancel step (runs after the final review's fixes)

Added 2026-12-22. Leo approved its look and words: "cancel looks fine". The mock-up is `documentation/mockups/support-cancel.html`; the server side is Tasks 12 and 13.

**Files:** Modify `components/support/SupporterPanel.js`, `components/support/support.module.css`, `app/support-the-club/SupportPage.js`, `components/profile/SupportSection.js`, this spec's sketch of the panel. Create `components/support/YourSupport.js`, and `components/support/CancelStep.js` if the panel would otherwise do too much. Test: `test/supportCancelStep.test.mjs`, `test/supportPage.test.mjs`, `test/supportPlaces.test.mjs`.

**Interfaces — Consumes:** `PATCH /api/support` `{ ending: true, now }` and `{ ending: false }`; 409 codes `ends_now_renewal`, `ends_now_failed`, `ends_later`, `not_supporter` (Tasks 12 and 13). **Produces:** `<YourSupport support name avatarUrl justJoined inSection>{what non-supporters see}</YourSupport>`: the panel for a supporter, its children for anyone else, and above them the line that says support has just ended. It stays mounted when the page refreshes, or that line would vanish with the panel.

**The buttons, by state:**

| State | Buttons | Small link under them |
|---|---|---|
| active | Change amount, Card and payments | Cancel my support |
| failed | Update your card (gold) | Cancel my support |
| ending | Change your mind, Card and payments | none |

"Card and payments" and "Update your card" open Stripe's page, as now. "Manage or cancel" goes.

**The step,** opened by the link, in the link's place: heading "Cancel your support?", one line, then "Cancel my support" and "Keep it going". Both are plain buttons, the same size. No reasons asked, no persuading.

| What would happen | `now` | The line |
|---|---|---|
| active | false | It’ll end on 14 February, and your badge stays until then. You won’t be charged again. |
| failed, or a 409 `ends_now_failed` | true | It’ll end straight away, and so will your badge. We won’t try your card again. |
| a 409 `ends_now_renewal` | true | This month’s payment won’t be taken, and your support ends today. So does your badge. |

A 409 changes the line and asks again: nothing has been done. The step stays open, focus goes to its heading, and the new line is read out. A 409 `ends_later` goes back to the first row with the page's fresh date. They must never press a button under words that aren't true, so while the fresh date is on its way the button waits.

**Afterwards:**

| Answer | What they see |
|---|---|
| `support` isn't null | The panel's "Your support is ending." with "Change your mind", which gets the focus |
| null, `payment: null` | Your support has ended, and we won’t try your card again. Thank you for everything you’ve put in. |
| null, `'stopped'` | Your support has ended, and this month’s payment won’t be taken. Thank you for everything you’ve put in. |
| null, `'refunded'` | Your support has ended. This month’s payment had just gone through, so we’ve refunded it in full. It can take a few days to reach you. Thank you for everything you’ve put in. |
| null, `'refund_due'` | Your support has ended. If this month’s payment still goes through, we’ll refund it in full. Thank you for everything you’ve put in. |
| null, `'refund_failed'` | Your support has ended. This month’s payment had just gone through, and we couldn’t refund it automatically. We’ll sort it out: email billing@manchestergents.com if it hasn’t reached you in a week. Thank you for everything you’ve put in. |

The last two aren't in the mock-up: Leo sees them before it goes live. "Change your mind" answers "Your support carries on. Thank you."

- [ ] **Step 1: Write the failing tests,** driving the real component: each row of the three tables; one press sends one request; "Keep it going" and Escape close the step and give the focus back to the link; opening the step closes the amounts form, and the other way round; a failed request leaves the step open with its error and nothing else changed; the line about having ended survives the refresh that swaps the panel for the offer, on the page and on the profile, and takes the focus; joining again clears it.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement,** with the mock-up's spacing and the panel's own `ask`.
- [ ] **Step 4: Run** the tests, then `npm run test:unit` and `npm run lint`. Expected: PASS.
- [ ] **Step 5: Look** at 1280 and 375 wide: each state, the page and the profile.
- [ ] **Step 6: Commit** `Supporters: cancel on our own page`

---

### Task 15: A rounded total, and three loose ends (runs after Task 14)

Added 2026-12-22. The final review showed that the exact total, next to the named list, let members work out what the last person to join gives. Leo: "sure" to rounding it. The loose ends are from the re-review of its fixes.

**Files:** Modify `lib/support/money.js`, `app/support-the-club/SupportPage.js`, `lib/consentContent.js`, `lib/support/service.js`, `lib/support/messages.js`, `app/api/admin/members/[userId]/route.js`, `app/api/register/route.js` only if a line there goes dead, `documentation/data-model.md`, `documentation/ENVIRONMENTS.md` where they'd be untrue, and the spec's lines on the total. Test: the existing `test/support*.test.mjs`.

- [ ] **Step 1: The total, tests first.** In `supportSummary`, everything shown comes from figures already rounded, so nothing finer reaches the browser:
  - Not covered: the total to the nearest £5. If that reaches the costs, the highest multiple of £5 below them. `fraction` is that figure over the costs, to the nearest tenth, never above 0.9.
  - Covered (still decided by the exact total): the extra to the nearest £5, and no sentence about extras when that's 0. `fraction` is costs over (costs + that extra), to the nearest tenth; 1 when there's no extra.
  - With costs of £47: `[499, 300, 1000, 200]` → "Together that’s about £20 of the £47 a month it costs to run.", 0.4. Nine of 499 and one of 478 → £45, 0.9 at most. Ten of 499 → covered, no extra, 1. The twelve amounts in the present test (£11 extra) → "The other £10 goes on extras for the club.", 0.8. With costs of £30 and a total of £29 → £25.
  - A test that one more supporter at £3 and at £4.99 can give the same line.
  - Below three paying supporters: as now.
- [ ] **Step 2: The words.** On the page, "and we never show amounts" becomes "and we never show what each person gives". In the policy, "They never see how much you pay." becomes "We never show them how much you pay."
- [ ] **Step 3: Loose ends, tests first.**
  - `endSupport`: when nothing can block the leaving, ask Stripe with `quick`, so nobody who never paid waits half a minute for a silent Stripe.
  - `endForGoneMember` and `dropCustomer`: if a cancel throws, admins are still told that a payment may have ended and a refund may be due, as the next message would find nothing live. Say "may have" only in that case. It still throws where it threw before.
  - Making someone a placeholder: once their payments have ended, their `Supporter` row goes, so no later step (a claim, or "Make X a full member" with a new email) can hand their Stripe page to someone else. Their paid records stay at Stripe. Late messages about them are still handled by the metadata path. If removing the row fails, the step fails with the same 503 and can be tried again.
- [ ] **Step 4: Run** the tests, then `npm run test:unit` and `npm run lint`. Expected: PASS.
- [ ] **Step 5: Commit** `Supporters: a rounded total that gives nobody away`

---

### Task 10: Try it for real on dev

**Files:** Create `e2e/support.e2e.test.mjs`. Modify `e2e/lib.mjs` (move `webSignIn` here from `hardening.e2e.test.mjs`), `e2e/README.md`.

- [ ] **Step 1 (Leo): Stripe's test mode.** Open the account, then in test mode: a product "Supporting Manchester Gents"; the customer portal saved with cancelling at the end of the period on, reasons and coupons off, switching plans off; "limit customers to one subscription" sending people to `https://dev.manchestergents.com/support-the-club`; failed payments end the subscription after the last retry; statement name `MANCHESTER GENTS`, public business name Manchester Gents, support email billing@manchestergents.com (Stripe hides these until the account is activated); email receipts on. Test keys into 1Password.
  - Done by the set-up chat, 2026-12-22, in the **new Manchester Gents sandbox** (`acct_1UpWY3JSoLD7MrTe`; Leo made a separate Stripe account for the club): product `prod_VrFB6dZbn30SqL`, the portal (it's the default, no id needed), one subscription per customer, failed payments (those emails use Stripe's own card page), receipts, branding, Link and Adaptive Pricing off, `dev.manchestergents.com` registered for Apple Pay and Google Pay. Both test keys are in 1Password, Homelab API Keys, "Stripe Sandbox API Key": `credential` is the secret key, `publishable_key` the other. Before using them, check that Stripe's `GET /v1/account` returns the id above. Statement name waits for activation. No webhook yet.
  - The first sandbox (`acct_1UpOXEJYNpX3GfRe`, product `prod_VrEK3IVtvB0UnD`) is not used any more. Leave it alone.
  - Check in the sandbox: a refund as Task 13 makes it, by paying the renewal invoice just before the cancel; and Stripe's form after our API refuses once.
  - Refund receipts are on. Not done yet: UAT isn't registered for Apple Pay and Google Pay (Task 11).
  - **Cancelling on Stripe's own page skips Task 13:** in the hour after a renewal, that month is still taken. Once our cancel step is on the site, ask Leo to turn cancelling off in the portal (sandbox now, live before opening), so our page is the only place to cancel.
  - Check in the sandbox: does Stripe's portal show a way back to our page? If not, supporters return by themselves, and the page must still be right without `?back=1`. Send a test email to billing@.
- [ ] **Step 2 (gate): Ask Leo,** then apply the migration to the dev database over `DIRECT_URL`, checking the host first. Put the test settings in the local `.env`.
- [ ] **Step 3: Write the e2e test,** skipped without `STRIPE_SECRET_KEY` and refusing a live key. Stripe's card page can't be driven from a script, so it joins by adding `pm_card_visa` to the customer the site made and creating the same subscription through Stripe's API, then opens `?thanks=1`:
  - joining at £4.99 and at £7.50 shows the right next payment and the badge
  - `amountPence: 199` is refused
  - changing to £10 changes Stripe's price, with no new invoice
  - hiding removes the badge and the name on the wall
  - cancelling at Stripe, then `?back=1`, shows the end date
  - deleting a throwaway member (made and removed straight in the `_dev` or `_uat` database, as `setup.mjs` does) cancels their subscription at Stripe
- [ ] **Step 4: Run** `npm run test:e2e:local`. Expected: PASS, old tests included.
- [ ] **Step 5: By hand on localhost,** with Stripe's published test cards: join by card, one that needs bank approval, a declined card, close the window and open it with another amount, two tabs, a window left open past 31 minutes. Check Stripe's form in the club's colours by eye, and that a customer deleted in the dashboard can join again. With a test clock, delete an account in the hour after a renewal: they mustn't be charged. Compare the page with the mock-up (Task 7, step 5).
- [ ] **Step 6: Commit,** then **(gate) ask Leo** to deploy dev, add the two secrets and create the webhook for `https://dev.manchestergents.com/api/support/webhook` with Task 4's four events and Task 13's two (`invoice.paid`, `refund.failed`), and register `dev.manchestergents.com` with Stripe for Apple Pay and Google Pay. Check it joins and cancels there without `?thanks=1`, so the messages alone do the work, and that the Worker still fits Cloudflare's size limit.

---

### Task 11: UAT, then live

Every step here waits for Leo. Not before 1 January 2027 and both store reviews.

- [ ] **Step 1:** Leo has checked the current UK subscription rules, and asked the accountant about reporting. Change the wording first if either needs it. Included: the reminder about every six months, and whether Stripe’s standard renewal email says what the rules ask, such as how to cancel. Those emails are on in both accounts since 2026-12-22 (Leo: "Turn them on"), 7 days before every payment and for everyone; their link to manage the subscription is off.
- [ ] **Step 2:** UAT: migration, settings, its own webhook with all six events, its address registered for Apple Pay and Google Pay, deploy. Run the e2e tests. Check the UAT app shows no trace of it, signed in as a supporter.
- [ ] **Step 3:** Set the admin line's `ends` in `lib/support/costs.js` to 12 months after the real opening day. Recheck the costs and the `checked` month.
- [ ] **Step 4:** Stripe live mode.
  - Done by the set-up chat, 2026-12-22 (Leo: "Set up live"; dashboard settings only): live account `acct_1UpWXdJkBmeQXUSL`, product `prod_VrFcatgBJnT18d`, the portal (the default), branding, receipts, the card emails, Link and Adaptive Pricing off, one subscription per customer, statement name MANCHESTER GENTS, `www.manchestergents.com` registered for Apple Pay and Google Pay.
  - Done since: the legal name, the support email billing@manchestergents.com, and card-problem emails linking to Stripe's card page (Leo: "Make the switch").
  - Leo: check payouts go to Starling. A live key with limited permissions into 1Password, once a key with the same limits has made every call in the sandbox, a refund and deleting a customer included.
  - Turn off cancelling on Stripe's own page once Task 14 is live there (Leo: "ok").
  - Check before using the keys that Stripe's `GET /v1/account` returns the live id above, then the webhook, with all six events (gate).
- [ ] **Step 5:** Production: back up, migrate, merge to `main`, deploy, then add the settings. It stays off until all four are there.
- [ ] **Step 6:** Leo chips in with his own card, checks the badge, changes the amount, cancels and refunds himself.
- [ ] **Step 7:** Update the KB (`/Volumes/claude/kb/projects/manchester-gents-site.md`, `pinstripehq.md`, `infra/1password.md`) with dates. Leo tells members on Instagram and at the February night. No announcement or email.
