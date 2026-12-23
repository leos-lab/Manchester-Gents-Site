# Support the club: ready for the 2027 subscription rules

Approved by Leo on 2026-12-23 ("Build it"), from the mock-up `documentation/mockups/support-2027-rules.html`. Adds to `2026-12-22-website-supporter-design.md`; where they differ, this one is right.

**Why.** From 1 January 2027 the subscription rules (Digital Markets, Competition and Consumers Act 2024, and SI 2026/1275) cover contracts made from that day, the day Support the club opens. Read from the final guidance of 10 December 2026. It's a reading of the guidance, not legal advice.

**Not doing:** a database change, a scheduled job, anything in the app, live or UAT settings.

## What people get

1. **Key facts** just above our button, following the amount chosen, and again above Stripe's button (`custom_text.submit`).
2. **Full terms** at `/support-the-club/terms?amount=<pence>`: public, kept out of search engines, linked by the button and in Stripe's form. The same words are in the joining email.
3. **First 14 days** (to the end of the day they joined plus 14, London): cancelling on the page ends support that day and refunds everything. The same happens however else it's stopped in that time: ended in Stripe's dashboard after an email, or by deleting the account. The right doesn't depend on how they tell us.
4. **Four emails**, all ours, sent when Stripe's message arrives: joined, reminder, ends on a date, ended today.
5. **Reminders** before the 7th, 13th, 19th… payment, so every six months, from Stripe's `invoice.upcoming` message, set to 7 days before.

## Approaches

- **Stripe's own emails:** its docs list no joining email and don't say what its reminder contains. A reminder with something missing is a listed breach. Kept for receipts only.
- **A daily job of ours for reminders:** needs a job and somewhere to remember what was sent. Dropped.
- **Stripe's messages (chosen):** nothing to store, and Stripe retries for three days if sending fails.

## How it works

| File | Job |
|---|---|
| `lib/support/rules.js` | `inFirstDays(since, at)`, `lastRefundDay(since)`; `supportView` gains `refundable` |
| `lib/support/terms.js` (new) | Every word of the facts and terms: `keyFacts`, `payNote`, `fullTerms`, `termsPath`. Safe in the browser |
| `lib/support/emails.js` (new) | What the four emails say. Pure |
| `lib/support/notices.js` (new) | `sendNotice(event, settled)`: which email a message calls for, and to whom |
| `lib/support/renewal.js` | `settlePayment` also refunds a first payment cancelled in the first 14 days: by Stripe's date for it, or by the note `cancelFirst` leaves on the ones we end |
| `lib/support/service.js` | `cancelSupport(userId, { now, refund })`, code `ends_now_refund`; Stripe's `custom_text` |
| `lib/support/messages.js` | Calls `sendNotice` last. Ends at once a subscription set to end later in its first 14 days |
| `lib/emailLayout.js`, `lib/email.js` | `rows` and `sections` blocks; `sendSupportEmail` |
| `components/support/SupportOffer.js`, `CancelStep.js`, `SupporterPanel.js`, `app/support-the-club/terms/page.js` | What members see |

- **Which email:** `invoice.paid` for a first invoice → joined. `invoice.upcoming` → reminder, if a sixth, twelfth… month is next. `customer.subscription.updated` that newly sets an end → ends on. `customer.subscription.deleted` → ended today, unless it ended on the date they'd been told.
- **To:** the address Stripe has for the customer, which we keep up to date, so it also works once the account has gone. Never to `@example.com`, which the e2e members use.
- **Only our stage's:** dev and UAT share the sandbox.
- **Last:** the email is the last thing done, so a retry never repeats a refund. An address the mail server refuses is logged, not retried.
- **What's true is asked of Stripe**, not read from the message, as everywhere else here.

## Risks to test for

1. The amount was changed in the first 14 days: the refund, and what's said of it, is what was paid, not the new amount.
2. A page left open from day 14 to day 15 (or longer): asked again, never a refund promised and not given.
3. Someone who never finished paying gets no "ended" email.
4. A repeated or late message: no second refund, no email about an end that's been undone.
5. Joined on the 31st, or near midnight in summer time: the right month count and dates.

**Found in review, and fixed (2026-12-23):**

- Someone who stopped just after the 14 days was refunded a month later, and someone who stopped just before could miss out. Our own cancels now carry a note, so no allowance on the clock is needed.
- With two subscriptions, stopping one said "you won't be charged again". The email now says the other carries on.
- A date set in Stripe's dashboard after the next payment, or on a failing one: the email says what may still be taken.
- A payment they've disputed with their bank isn't promised a second time (`disputed`); the admins are told to accept the dispute.
- Whoever claims an account later is never named to the person who paid before.

**Known gap:** a request by email in the first 14 days that's only acted on afterwards isn't refunded by itself. Leo does that in Stripe.

**Known gap:** someone who cancels, then changes their mind in the last week before a reminder month, gets no reminder that time. They've just chosen to carry on.
