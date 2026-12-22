# Environments

Three environments, each with its own database, chat server, photo site and app build.

| | Dev | UAT | Prod |
|---|---|---|---|
| Git branch | `dev` | `uat` | `main` |
| Website | **Cloudflare Worker `mg-site-dev`** → dev.manchestergents.com (since 2026-11-30; and `next dev` on your Mac) | **Cloudflare Worker `mg-site-uat`** → uat.manchestergents.com (since 2026-12-22) | **Cloudflare Worker `mg-site`** → www.manchestergents.com, and the bare domain redirects there (since 2026-12-22) |
| Database (PinstripeHQ DB on the N100) | `manchester_gents_dev` | `manchester_gents_uat` | `manchester_gents_prod` |
| Chat server (N100, `mg-chat`) | `chat-dev` service + `tunnel-dev`, chat-dev.manchestergents.com | `chat-uat` service + `tunnel-uat`, chat-uat.manchestergents.com | not set up yet (chat.manchestergents.com is kept for it) |
| Pinstripe site | `manchestergents-dev` (parent: live) | `manchestergents-uat` (parent: live) | `manchestergents` |
| App | `APP_VARIANT=development`, `com.manchestergents.app.dev`, DEV badge | `APP_VARIANT=uat` / EAS profile `uat`, `com.manchestergents.app.uat`, UAT badge | EAS profile `production`, `com.manchestergents.app` |
| Email | to members, from dev@manchestergents.com | to members, from uat@manchestergents.com | to members, from info@manchestergents.com |

All apps are called MCR Gents and install side by side.

## Rules

- Changes move `dev` → `uat` → `main`. Work on `dev`. To promote, merge `dev` into `uat` and run `npm run cf:deploy:uat`, then merge `uat` into `main` and deploy prod from it (below). Pushing a branch deploys nothing by itself.
- **Prod deploys to Cloudflare from `main`, with Leo's go-ahead each time:** `CF_PROD_GO_LIVE=www.manchestergents.com npm run cf:deploy:prod`. It doesn't launch the site: "coming soon" is a switch in the database (Admin, Security). Deploy from a clean clone with the tested `package-lock.json` copied in, as it isn't in git.

- Never run migrations against `production`. Migrate dev, then UAT, over the direct (non-pooler) URL. Before each one, check the host.
- Dev and UAT hold real member emails, and since 2026-11-01 they email members for real (`EMAIL_FROM` says which site sent it). All three send through heracles.mxrouting.net as leoleung@manchestergents.com. To send every email to one test inbox instead, set `EMAIL_REDIRECT_TO`.
- **Dev deploys to Cloudflare:** `npm run cf:deploy:dev`. It builds committed code only and needs `npx wrangler login` once on the Mac. Worker settings are in `wrangler.jsonc`, public build settings in `cloudflare/<env>.build.env`, and secrets are Worker secrets. The database is reached through Hyperdrive (`mg-dev`, `mg-uat`). See `documentation/HOSTING-PLAN.md`. Vercel `mg-dev` is no longer on the dev domain and is kept only to roll back.
- The old Vercel projects (`mg-new`, `mg-uat`, `mg-dev`) are paused and not connected to GitHub (2026-12-22). Don't unpause them: they run old code on live member data.
- `mcr.gent` and `www.mcr.gent` redirect to the same page on www.manchestergents.com: Worker `mcr-gent-redirect`, in `cloudflare/mcr-gent/` (`npx wrangler deploy` from that folder).
- Dev and UAT Pinstripe sites have the live site as their parent. They show all live events and photos, which are marked `inherited`, and their databases keep the live photo ids. Uploads go to their own site and folder. Uploading to a live event creates the site's own event of the same name, so those photos never land in the live event.
- Deletes and photo changes always pass `?site=<own slug>`. Pinstripe refuses them for a photo from another site, so dev and UAT can never change live photos. Keep that query parameter on any new Pinstripe change call.
- The UAT chat server reads `chat-server/.env.uat` on the N100. It runs because `COMPOSE_PROFILES=uat` is set in `chat-server/.env`.
- Link previews: the chat server asks the website for a link's card at `/api/internal/link-preview` with `LINK_PREVIEW_SECRET`, one value per environment, set on both the website (a Worker secret on dev, a Vercel variable on UAT and prod) and in that environment's chat env file. Without it the route answers 503 and messages get no cards. The website does the fetching; the chat server never fetches members' links.
- Browser notifications (Web Push): one VAPID key pair per environment, kept in 1Password. The chat env file has `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (web push is off without both, and the server logs it at start). The website has only the public key, as `NEXT_PUBLIC_VAPID_PUBLIC_KEY`; it's inlined at build time, so on dev it goes in `cloudflare/dev.build.env` and on UAT and prod it's a Vercel variable set before the build. Browsers save subscriptions through `/api/v1/web-push`; the website hands its own sends (announcements, reminders, admin alerts) to the chat server as `web_push` notices on `mg_chat`, and only the chat server sends. It sends only to the browsers' push services (Google, Mozilla, Apple, Microsoft).
- A new website address must be added in two places. Photos: add it to `CORS_ALLOWED_ORIGINS` in `/opt/Pinstripe-API/.env` on the N100, then `docker compose up -d app`. Chat: add it to `ALLOWED_ORIGINS` in that environment's chat env file. Otherwise browsers block the requests.
- Databases live on PinstripeHQ DB (`/opt/pinstripehq-db` on the N100, repo leos-lab/PinstripeHQ-DB), moved off Neon on 2026-11-07. Connection strings: `bin/pgdb url manchester_gents_<env>` there. Vercel uses `DATABASE_URL` (via db.pinstripehq.com:6432); migrations use `DIRECT_URL`; the chat servers use `INTERNAL_DATABASE_URL` over the `pinstripehq-db` docker network.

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

**Removing a setting doesn't stop payments.** It turns support off on the site, but Stripe carries on taking existing payments, nobody can cancel on the site, and Stripe's messages get a 404. Without the secret key, someone who may be paying can't delete their account either. To stop payments, cancel the subscriptions in Stripe first.

The club has its own Stripe accounts, separate from PinstripeHQ's:

| Stages | Account | Product | Keys |
|---|---|---|---|
| Dev, UAT | Sandbox `acct_1UpWY3JSoLD7MrTe` | `prod_VrFB6dZbn30SqL` | 1Password, Homelab API Keys, "Stripe Sandbox API Key" (`credential` is the secret key, `publishable_key` the other) |
| Prod | Live `acct_1UpWXdJkBmeQXUSL` | `prod_VrFcatgBJnT18d` | None yet |

The stage comes from the host in `NEXTAUTH_URL` (`lib/stage.js`), and `lib/support/config.js` checks the kind of key:

- **Prod:** the secret key must start `sk_live_` or `rk_live_`, and the publishable key `pk_live_`.
- **Dev, UAT and local:** the publishable key must start `pk_test_`, and the secret key must not be a live one.

With the wrong kind, support is off and the log says so. It doesn't check that the keys, product and webhook secret belong to the same account.

**Webhook:** each deployed stage has its own, at `<site>/api/support/webhook` (for example `https://dev.manchestergents.com/api/support/webhook`), with its own signing secret. Use API version `2026-12-16.endive`, the one the code's `stripe` library uses. It needs six events:

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.paid`
- `refund.failed`

Dev and UAT share the sandbox, so each hears about the other's members. Messages carry the stage, and another stage's are ignored.

A local copy counts as dev, so test payments locally with dev's own database. With any other database:

- A subscription made on the local copy carries `stage: 'dev'`, and the sandbox sends messages about it to dev.manchestergents.com. If that member isn't in dev's database, dev takes them for a deleted account, cancels the subscription and logs that they should be refunded.
- Sandbox messages passed on to the local copy do the same to dev members it can't find.

**Six years, then delete.** The privacy policy says records of payments are kept for six years, and nothing deletes Stripe's records by itself. Once a year, someone goes through the live account in Stripe's dashboard for customers who aren't paying and whose last payment was over six years ago, deletes each one, and redacts their personal data ([Stripe's redaction tool](https://docs.stripe.com/privacy/redaction)). Deleting a customer alone keeps their past payments.

**Before this code is deployed to a stage**, run the migration `20261223090000_supporters` on its database, even with support off: deleting an account reads the `Supporter` table.

**Copying live data:** empty the `Supporter` table in the copy (`DELETE FROM "Supporter";`). Its rows point at real people's Stripe customers, which dev or UAT must never act on.
