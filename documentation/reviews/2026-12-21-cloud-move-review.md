# Cloud move and R2: what happens, in what order, for review

Written 21 December 2026, for Leo to review before anything changes. It follows the KB runbook (`kb/plans/cloud-switch-over.md`) and your rule: **nothing leaves the N100**. The cloud runs the live copies; the N100 keeps everything as the fallback.

## Where things stand

- **Ready:**
  - the Hetzner VPS, with WireGuard to the N100;
  - a live read-only copy of every database on the VPS, streaming with 0 bytes behind, no failures;
  - PgBouncer on the VPS (not yet public);
  - the R2 buckets, with all 7,823 photos copied once;
  - the uptime database check;
  - the alert email for when the copy falls behind.
- **Not started:** the switch itself, chat on the VPS, Pinstripe-API on R2, the app update server, backups to R2, the failover drill.
- **The catch:** the cloud copy has only been streaming cleanly since 7.20pm on 21 December. Your runbook asks for "a few days" of clean logs first, so **the earliest sensible switch is Thursday 24 December**.

## The steps, in order

| # | Step | What changes | Downtime | Who it affects | Time |
|---|---|---|---|---|---|
| 1 | **Database switch** | The VPS becomes the live database for every project. `db.pinstripehq.com` points at the VPS. The N100 becomes the live copy that can take over (`bin/pgdb failover`) | About 15 minutes with writes blocked, MG in maintenance mode | Every project at once: MG, Board Games, DPRR, Pinstripe-API, jlr, mtme, London York | ~1 hour including checks |
| 2 | **MG chat to the VPS** | chat-dev, chat-uat and a new chat-prod run on the VPS behind the same Cloudflare tunnels (a tunnel can have two connectors). The N100's chat containers stay installed, stopped | A few seconds per environment while the tunnel moves. Apps reconnect by themselves | MG chat | ~1–2 hours |
| 3 | **Photos on R2 (Pinstripe-API)** | Code change in the Pinstripe-API repo (storage on R2), then Pinstripe-API runs on the VPS. The N100 copy stays, stopped, with an hourly mirror of R2. Today photos only work while the house is online | None if done carefully (copy, then switch the address) | MG gallery, uploads, night photos | ~half a day to a day. **Its own session in that repo** |
| 4 | **App update server** | New, on the VPS from day one (see the OTA design) | None (new) | The app | ~half a day |
| 5 | **Backups and a drill** | Nightly dumps to R2 (30 days) as well as the N100. Then one practice failover: stop the VPS database, run MG from the N100, switch back | A few minutes during the drill | Every project, briefly | ~2–3 hours |

## How this fits with the chat work

- Done tonight on dev: the new keys and the dev database update (adds tables and columns only; the current chat server and website run fine with it).
- **Waiting, as you asked:** pushing `dev`, rebuilding chat-dev, deploying the dev website, the app builds, and the full test of every screen.
- **Best order:** steps 1 and 2 first, so the chat rollout and the full test happen once, on the cloud setup that members will actually use. Testing on the N100 first and then moving would mean testing twice.

## Decisions for you

1. **When to switch the database** (step 1): a quiet hour from Thursday 24 December onwards. I'd suggest a late evening. It affects every project for about 15 minutes.
2. **Which chat environments move** (step 2): I'd move all three, so dev and UAT test exactly what prod runs.
3. **Pinstripe-API on R2** (step 3): shall I start it as its own session in the Pinstripe-API repo? It's real code work, separate from this one.
4. **App updates:** the questions at the end of the OTA design.
5. **Read receipts on production** (from the chat work): when they start counting. I'd set it on the day the new app is in the stores.

Every deploy, restart, DNS and database change will still need your OK at the time.
