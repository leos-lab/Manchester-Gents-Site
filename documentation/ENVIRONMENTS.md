# Environments

Three environments, each with its own database, chat server, photo site and app build.

| | Dev | UAT | Prod |
|---|---|---|---|
| Git branch | `dev` | `uat` | `main` |
| Website | **Cloudflare Worker `mg-site-dev`** → dev.manchestergents.com (since 2026-11-30; and `next dev` on your Mac) | **Cloudflare Worker `mg-site-uat`** → uat.manchestergents.com (since 2026-12-22) | **Cloudflare Worker `mg-site`** → www.manchestergents.com, and the bare domain redirects there (since 2026-12-22) |
| Database (PinstripeHQ DB: primary on the Hetzner VPS since 2026-12-22, read-only standby on the N100) | `manchester_gents_dev` | `manchester_gents_uat` | `manchester_gents_prod` |
| Chat server (`mg-chat`, on the VPS in `/opt/mg-chat`; stopped standby on the N100) | `chat-dev` service + `tunnel-dev`, chat-dev.manchestergents.com | `chat-uat` service + `tunnel-uat`, chat-uat.manchestergents.com | `chat-prod`, chat.manchestergents.com (since 2026-12-22) |
| Pinstripe site | `manchestergents-dev` (parent: live) | `manchestergents-uat` (parent: live) | `manchestergents` |
| App | `APP_VARIANT=development`, `com.manchestergents.app.dev`, DEV badge | `APP_VARIANT=uat` / EAS profile `uat`, `com.manchestergents.app.uat`, UAT badge | EAS profile `production`, `com.manchestergents.app` |
| Email | to members, from “[DEV] Manchester Gents” (dev@manchestergents.com) | to members, from “[UAT] Manchester Gents” (uat@manchestergents.com) | to members, from info@manchestergents.com |

All apps are called MCR Gents and install side by side.

## Rules

- Changes move `dev` → `uat` → `main`. Work on `dev`. To promote, merge `dev` into `uat` and run `npm run cf:deploy:uat`, then merge `uat` into `main` and deploy prod from it (below). Pushing a branch deploys nothing by itself.
- **Prod deploys to Cloudflare from `main`, with Leo's go-ahead each time:** `CF_PROD_GO_LIVE=www.manchestergents.com npm run cf:deploy:prod`. It doesn't launch the site: "coming soon" is a switch in the database (Admin, Security). Deploy from a clean clone with the tested `package-lock.json` copied in, as it isn't in git.

- Never run migrations against `production`. Migrate dev, then UAT, over the direct (non-pooler) URL. Before each one, check the host.
- Dev and UAT hold real member emails, and since 2026-11-01 they email members for real (`EMAIL_FROM` says which site sent it). All three send through heracles.mxrouting.net as leoleung@manchestergents.com. To send every email to one test inbox instead, set `EMAIL_REDIRECT_TO`.
- **News emails go through Amazon SES** (MXroute doesn't allow marketing): club news and "Are you coming?", which is every email with a "Turn them off" link. Settings: `NEWS_EMAIL_FROM`, `NEWS_SMTP_HOST` and `NEWS_SMTP_PORT` in `wrangler.jsonc`, and the Worker secrets `NEWS_SMTP_USER` and `NEWS_SMTP_PASS`. Without them all, news goes through MXroute as before. `EMAIL_REDIRECT_TO` catches news too.
- **What the club itself is told goes through Amazon SES too**: member reports and their reminders, tester feedback, and Android testers to add. Same settings, starting `CLUB_` (1Password: `aws-ses-mg-alerts-smtp`). If Amazon fails, or the login isn't set, MXroute sends it.
- **Every other email to members goes through Amazon SES as well**: passwords, confirming an address, supporter payments, a night they're going to, beta testers. Same settings, starting `ACCOUNT_` (1Password: `aws-ses-mg-account-smtp`), and the same MXroute fallback. When an address no longer works, Amazon tells `/api/email/ses` and the admins get a notification from the site that sent it.
- Spam complaints: Amazon posts them to `/api/email/ses?k=<SES_EVENTS_SECRET>` (a Worker secret, one value per stage) and that member's news is turned off. Without the secret the address answers 503.
- **Dev deploys to Cloudflare:** `npm run cf:deploy:dev`. It builds committed code only and needs `npx wrangler login` once on the Mac. Worker settings are in `wrangler.jsonc`, public build settings in `cloudflare/<env>.build.env`, and secrets are Worker secrets. The database is reached through Hyperdrive (`mg-dev`, `mg-uat`). See `documentation/HOSTING-PLAN.md`. Vercel `mg-dev` is no longer on the dev domain and is kept only to roll back.
- The old Vercel projects (`mg-new`, `mg-uat`, `mg-dev`) are paused and not connected to GitHub (2026-12-22). Don't unpause them: they run old code on live member data.
- `mcr.gent` and `www.mcr.gent` redirect to the same page on www.manchestergents.com: Worker `mcr-gent-redirect`, in `cloudflare/mcr-gent/` (`npx wrangler deploy` from that folder).
- Dev and UAT Pinstripe sites have the live site as their parent. They show all live events and photos, which are marked `inherited`, and their databases keep the live photo ids. Uploads go to their own site and folder. Uploading to a live event creates the site's own event of the same name, so those photos never land in the live event.
- Deletes and photo changes always pass `?site=<own slug>`. Pinstripe refuses them for a photo from another site, so dev and UAT can never change live photos. Keep that query parameter on any new Pinstripe change call.
- The chat servers run from `/opt/mg-chat` on the VPS, not from the old `chat-server` copy on the N100.
- Link previews: the chat server asks the website for a link's card at `/api/internal/link-preview` with `LINK_PREVIEW_SECRET`, one value per environment, set on both the website (a Worker secret on dev, a Vercel variable on UAT and prod) and in that environment's chat env file. Without it the route answers 503 and messages get no cards. The website does the fetching; the chat server never fetches members' links.
- Report emails: every report is also emailed to `REPORTS_EMAIL` (a website setting, `reports@manchestergents.com` unless set). For a chat message the chat server asks the website, at `/api/internal/report-email`, with the same `LINK_PREVIEW_SECRET` and its `WEBSITE_URL`. Release the website first. Test members' reports email nobody.
- Report reminders: while a report is open, admins get a priority notification and `REPORTS_EMAIL` an email 12, 6, 2 and 1 hours before its 24 hours are up (`lib/reportReminders.js`). The chat server asks the website to check every 5 minutes, at `/api/internal/report-reminders`, with the same `LINK_PREVIEW_SECRET`. Needs the migration `20261224150000_report_reminders`. Release in this order: migration, website, chat server.
- On live, all three Stripe values (`STRIPE_PUBLISHABLE_KEY` too) are Worker secrets, so don't add that one to `wrangler.jsonc` as well: the names would clash.
- Browser notifications (Web Push): one VAPID key pair per environment, kept in 1Password. The chat env file has `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (web push is off without both, and the server logs it at start). The website has only the public key, as `NEXT_PUBLIC_VAPID_PUBLIC_KEY`; it's inlined at build time, so on dev it goes in `cloudflare/dev.build.env` and on UAT and prod it's a Vercel variable set before the build. Browsers save subscriptions through `/api/v1/web-push`; the website hands its own sends (announcements, reminders, admin alerts) to the chat server as `web_push` notices on `mg_chat`, and only the chat server sends. It sends only to the browsers' push services (Google, Mozilla, Apple, Microsoft).
- A new website address must be added in two places. Photos: add it to `CORS_ALLOWED_ORIGINS` in `/opt/Pinstripe-API/.env` on the N100, then `docker compose up -d app`. Chat: add it to `ALLOWED_ORIGINS` in that environment's chat env file. Otherwise browsers block the requests.
- Databases live on PinstripeHQ DB (repo leos-lab/PinstripeHQ-DB), moved off Neon on 2026-11-07. Since 2026-12-22 the primary is on the Hetzner VPS (`db.pinstripehq.com` points there) and the N100 is a read-only standby. Connection strings: `bin/pgdb url manchester_gents_<env>` in `/opt/pinstripehq-db` on the N100; commands there that write don't work. Vercel uses `DATABASE_URL` (via db.pinstripehq.com:6432); migrations use `DIRECT_URL`; the chat servers use `INTERNAL_DATABASE_URL` over the `pinstripehq-db` docker network.

## Counting (analytics)

Code: `lib/analytics/`, `/api/visit`, `/api/internal/app-checks`, `/api/internal/analytics`. Each stage needs the migration `20261224120000_analytics` on its database; without it nothing is counted and the site works as before.

| Setting | Kind, and where it's set | What it does |
|---|---|---|
| `ANALYTICS_OFF` | Not set normally. A Worker secret, so it needs no deploy: `npx wrangler secret put ANALYTICS_OFF --env prod` (leave out `--env` for dev) | `1` stops counting visits and sign-ins, and takes the apps' part out of the privacy policy |
| `COUNT_APPS` | var in `wrangler.jsonc`: `1` on dev and UAT, `0` on live | `1` turns on the apps' counting and describes it in the privacy policy. Stays `0` on live until both stores' answers and the live builds cover it |
| `ANALYTICS_WRITE_SECRET` | Worker secret, one value per stage. Set on dev and UAT; **not on live**, which doesn't count apps yet | Lets the update server post to `/api/internal/app-checks`. The same value goes in the update server's `ANALYTICS_SECRET_<CHANNEL>` on the VPS. Without it the address answers 503 and no update take-up is kept |
| `ANALYTICS_READ_SECRET` | Worker secret, one value per stage. Set on all three | Lets the portal on pinstripehq.com read the numbers, with members' names, from `/api/internal/analytics`. The portal holds the same values as `MG_ANALYTICS_SECRET_LIVE`, `_UAT` and `_DEV`: change one and change the other. Must differ from `ANALYTICS_WRITE_SECRET`. Without it the address answers 503 |
| `ANALYTICS_SKIP` | Worker secret (addresses aren't kept in this public repo) | Accounts to leave out of the daily totals that aren't test members, such as the store reviewers': email addresses, separated by commas |
| `VISIT_SALT` | Workers KV binding, in `wrangler.jsonc`, one namespace for each stage (`mg-visit-salt-dev`, `-uat`, `-prod`) | Keeps the random value that changes daily, which visitor codes are made from |
| `RL_VISIT` | Rate limit in `wrangler.jsonc` | At most 60 visits a minute from one address (for IPv6, from one /64 network) |
| `RL_VISIT_ALL` | Rate limit in `wrangler.jsonc` | At most 600 visits a minute from everyone together, at each Cloudflare location |

### Refused sign-ins

`lib/securityCounts.js` counts wrong passwords and requests over a rate limit, for each ten minutes, with nothing about who. Needs the migration `20261224190000_security_counts` before `SECURITY_COUNTS` is `1`.

| Setting | Kind, and where it's set | What it does |
|---|---|---|
| `SECURITY_COUNTS` | var in `wrangler.jsonc`: `1` on all three | `1` turns the counting on |
| `SECURITY_READ_SECRET` | Worker secret, one value per stage | Lets a private watcher read `/api/internal/security`. Without it the address answers 503 |

**Cloudflare's own request logs and traces are off** in every stage (`observability` in `wrangler.jsonc`: `invocation_logs` and `traces.enabled` are `false`; the environments inherit it, and `test/wranglerConfig.test.mjs` checks all three). Each of those lines holds the request's headers, so the visitor's address, their browser and the page they came from, for up to 7 days, and the privacy policy says we keep neither. The site's own log lines stay on, and never have an address, a header or a member's page in them: log an error's `code` or `name`, not the error. To look into a problem, watch live with `npx wrangler tail`, which keeps nothing. **After each stage's deploy, check the dashboard** (Workers & Pages → the Worker → Settings → Observability): invocation logs and traces are off, and a new line under Logs has no request headers with it. A setting changed there lasts only until the next deploy.

`VISIT_SALT` has one namespace for each stage, made on 24 December 2026. Never share one between stages. Without it each running copy of the site makes its own value, so one visitor can be counted more than once.

A day keeps at most 20,000 visits (`MOST_VISITS_A_DAY` in `lib/analytics/settings.js`). Past any of these limits nothing is saved and the visitor sees no difference; the log says once per running copy when a day is full, and the report names the day.

On a local copy `ANALYTICS_OFF`, `COUNT_APPS`, `ANALYTICS_WRITE_SECRET`, `ANALYTICS_READ_SECRET` and `ANALYTICS_SKIP` go in `.env`.

## Card payments on the website (Stripe)

Built, not switched on yet (2026-12-22). Code: `lib/support/`, `app/api/support/`, `/support-the-club`.

Each stage needs all four settings. Without any one of them support is off for everyone: the page, the webhook and `/api/support/*` answer 404 and no badges show.

| Setting | Kind | What it is |
|---|---|---|
| `STRIPE_SECRET_KEY` | Worker secret | The account's secret or restricted key |
| `STRIPE_WEBHOOK_SECRET` | Worker secret | The signing secret of that stage's webhook |
| `STRIPE_PRODUCT_ID` | var in `wrangler.jsonc` | The product monthly payments are made against (already set) |
| `STRIPE_PUBLISHABLE_KEY` | var in `wrangler.jsonc`, not secret | The key the payment form uses in the browser (add when support opens) |

On a local copy all four go in `.env`. If no messages are forwarded to it, `STRIPE_WEBHOOK_SECRET` can be any made-up value.

**Removing a setting doesn't stop payments.** It turns support off on the site, but Stripe carries on taking existing payments, nobody can cancel on the site, and Stripe's messages get a 404. Without the secret key, or with another account's, someone who may be paying can't delete their account or be removed, and nobody who has ever opened the payment window can be made a placeholder. A placeholder with a support row left over can't be saved either, until the right key is back or the row is deleted. Anyone else can still leave, and the log gives their Stripe customer id to look up by hand. To stop payments, cancel the subscriptions in Stripe first.

**After support has been off for more than about three days**, Stripe has given up on some messages. Before trusting the badges and the total, resend the missed ones from the webhook's page in Stripe's dashboard.

**Once anyone pays, don't roll the site back past this feature.** The old code deletes accounts without ending their payments, and has no address for Stripe's messages.

The club has its own Stripe accounts, separate from PinstripeHQ's:

| Stages | Account | Product | Keys |
|---|---|---|---|
| Dev, UAT | Sandbox `acct_1UpWY3JSoLD7MrTe` | `prod_VrFB6dZbn30SqL` | 1Password, Homelab API Keys, "Stripe Sandbox API Key" (`credential` is the secret key, `publishable_key` the other). UAT's secret key is "Stripe Sandbox Limited Key", so it works as live will |
| Prod | Live `acct_1UpWXdJkBmeQXUSL` | `prod_VrFcatgBJnT18d` | 1Password, Homelab API Keys, "Stripe Live API Key" (`credential`, `publishable_key`, `webhook_signing_secret`). Not on the Worker yet |

The stage comes from the host in `NEXTAUTH_URL` (`lib/stage.js`), and `lib/support/config.js` checks the kind of key:

- **Prod:** the secret key must start `sk_live_` or `rk_live_`, and the publishable key `pk_live_`.
- **Dev, UAT and local:** the publishable key must start `pk_test_`, and the secret key must not be a live one.

With the wrong kind, support is off and the log says so, once for each running copy of the site. It doesn't check that the keys, product and webhook secret belong to the same account.

If the log says "Stripe has no customer cus_…", the secret key is another account's, or the row is from an account used before. Nothing is changed or wiped, but that member can't join, change or cancel, or leave if they may be paying, until the right key is back. Rows left on dev or UAT from an old sandbox can be deleted.

With a restricted key, the site writes customers (deleting included), Checkout sessions, subscriptions, invoices, refunds and customer portal sessions, and reads invoice payments. That's from the code's calls: try the key in the sandbox first. Without the right to read customers, nobody who's paying can leave. Without the right to write invoices, the site can't void what's unpaid when a subscription ends: the invoice stays open and can still be paid, and each `customer.subscription.deleted` message about a subscription with an open invoice fails, so Stripe sends it again.

**The live account needs two of Stripe's settings**, as in the sandbox, before support opens:

- "Limit customers to one subscription" on. It stops someone with two tabs open from paying twice.
- Failed payments retried for two weeks, then the subscription cancelled. The page says "Stripe will try again over the next two weeks", so change both together.

**Webhook:** each deployed stage has its own, at `<site>/api/support/webhook` (for example `https://dev.manchestergents.com/api/support/webhook`), with its own signing secret. Use API version `2026-12-16.endive`, the one the code's `stripe` library uses. It needs seven events:

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.paid`
- `invoice.upcoming`
- `refund.failed`

**Set "Upcoming renewal events" to 7 days** in Stripe's subscription settings, for the sandbox and for live. Stripe then sends `invoice.upcoming` a week before each payment, and the site emails a reminder before every sixth month's. The terms promise 3 to 10 days, so change both together. Without the event or the setting, reminders don't go out on time or at all, and nothing says so. Turn off Stripe's own email about upcoming renewals, or members get two.

**Emails to supporters** are sent when these messages arrive (`lib/support/notices.js`), to the address Stripe has: after joining, before every sixth month's payment, and when support is stopped or ends. If sending fails, the site answers with an error and Stripe sends the message again, for up to three days on live. **Dev and UAT send them for real too**, so only join there as yourself or a test member.

**In the first 14 days**, a subscription that's stopped is ended at once and refunded, however it was stopped: on our page, in Stripe's dashboard, or by the account being deleted. It goes by when Stripe was told. If someone emailed in time but it's ended in Stripe after their 14 days, refund it by hand.

Dev and UAT share the sandbox, so each hears about the other's members. Messages carry the stage, and another stage's are ignored.

A local copy counts as dev, so test payments locally with dev's own database. With any other database:

- A subscription made on the local copy carries `stage: 'dev'`, and the sandbox sends messages about it to dev.manchestergents.com. If that member isn't in dev's database, dev takes them for a deleted account, cancels the subscription and logs that they should be refunded.
- Sandbox messages passed on to the local copy do the same to dev members it can't find.

**Six years, then delete.** The privacy policy says records of payments are kept for six years, and nothing deletes Stripe's records by itself. Once a year, someone goes through the live account in Stripe's dashboard for customers who aren't paying and whose last payment was over six years ago, deletes each one, and redacts their personal data ([Stripe's redaction tool](https://docs.stripe.com/privacy/redaction)). Deleting a customer alone keeps their past payments.

**Who's still in Stripe.** When someone leaves or is made a placeholder, the site ends what could still charge them. It then deletes their customer if Stripe has no paid invoice for them, and keeps it if there is one. If someone who isn't paying as far as we know deletes their account or is removed, or a placeholder with a support row left over is claimed, and Stripe can't be asked, it goes ahead and the log has the customer id: look it up in Stripe, end anything live, and delete it if they never paid.

**Alerts to admins' phones**, each with the Stripe customer or invoice id to look up:

- a refund didn't go through
- a refund is waiting on a dispute: they asked their bank for a payment we owe them back. Accept the dispute in Stripe
- payments ended, or may have ended, after someone had already left, been made a placeholder, or had their old account claimed (they may be owed a refund). "May have" means Stripe didn't confirm the cancel: check that nothing is still live. Each running copy of the site says it once per customer
- a member is paying on two Stripe customers (neither is cancelled; it can come again later, as each running copy of the site only remembers its own)

**Before this code is deployed to a stage**, run the migration `20261223090000_supporters` on its database, even with support off. Without the `Supporter` table, deleting an account, removing a member, making one a placeholder, saving an existing placeholder and claiming one all fail. Running the migration before the deploy is harmless: the old code doesn't use the table.

**Copying live data:** empty the `Supporter` table in the copy (`DELETE FROM "Supporter";`). Its rows point at real people's Stripe customers, which dev or UAT must never act on.
