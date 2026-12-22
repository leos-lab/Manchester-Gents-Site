# Self-hosted app updates (OTA): design for review

Status: **draft for Leo's review**, 21 December 2026. Nothing built yet.

## Why

Fixes to the app's JavaScript reach members within a day, without a store review and without paying Expo. It has to be in the **first production store build**: a build without it can never receive an update. (Decided in the side chat, 21 Dec.)

## What members see

- Nothing, most of the time. The app checks for an update each time it opens, downloads it in the background, and uses it **the next time it's opened from closed**. This is what most apps do. Nobody sees a spinner or a prompt.
- For an urgent fix I can mark the update **"apply now"**. The app then reloads itself the next time it comes back to the front with no chat being typed in. Default: off.
- If an update ever crashes on start, expo-updates goes back to the last version that worked, by itself.

## Goals and non-goals

- **Goals:** £0; works on iOS and Android; signed so only your key can push code to members' phones; one command to publish, one to roll back; dev, UAT and production kept apart.
- **Non-goals:** native changes (new modules, permissions, icons). Those still need a store build, and the app's "runtime version" makes sure an update never reaches a build it doesn't fit.
- **Anti-goal:** a broken update stranding members. Covered by expo-updates' own fallback, the rollback command, and publishing to dev and UAT first.

## Approaches considered

1. **EAS Update (Expo's hosted service).** Least work, but it's a paid service past the free tier and needs EAS. You ruled it out.
2. **A static manifest in R2, no server.** It's free and simple, but expo-updates needs a different answer per platform, runtime version and channel, and a rollback means rewriting files in place. That's brittle.
3. **A small update server (recommended).** About 300 lines of Node using Expo's open "updates protocol", like the chat server: in this repo (`update-server/`), with tests, in Docker. Update files live in R2.

## How it works (recommended)

- **App** (`mobile/app.config.js`): `expo-updates` with `updates.url = https://updates.manchestergents.com/manifest`. A channel per build (`development`, `uat`, `production`) is sent as a header. `runtimeVersion: { policy: 'fingerprint' }` means an update only reaches builds with exactly the same native code. Code signing uses an embedded certificate.
- **Signing:** an RSA key pair. The **private key stays in 1Password and on the Mac at publish time**. The publish script signs each update's manifest, and the server only ever serves signatures it was handed. So a break-in on the server can't push code to phones.
- **Publish** (`npm run app:publish -- --channel uat`): `expo export`, upload the bundles and assets to R2 (`mg-app-updates` bucket, private), sign, then tell the server "this is now the latest for channel X / runtime Y". It prints the update id.
- **Roll back** (`npm run app:rollback -- --channel production`): point the channel at the previous update, or at "the version built into the app". Phones pick it up at their next open.
- **Where it runs:** the live copy on the Hetzner VPS (next to the database after the cloud move), behind a Cloudflare tunnel. The **same container is installed on the N100 and stopped**, as your fallback rule says. The data is a small JSON file per channel in R2, so either copy can serve.
- **Cost:** £0 (R2 free tier; the bundles are a few MB each).

## What needs your OK at the time

- Creating the R2 bucket `mg-app-updates`. I can do it with the existing R2 API token if its scope allows; otherwise you create it in the dashboard.
- Making the signing key. I make it, and you save the private key in 1Password (**Homelab Env Files**), since my access there is read-only.
- DNS / tunnel route for `updates.manchestergents.com` (and `updates-dev.` if you want dev separate).
- Starting the container on the VPS, and installing it (stopped) on the N100.
- The first build with it: Release builds on the simulators and emulator, then TestFlight / Play internal later.

## Left to the builder

The exact protocol details (multipart manifest, `expo-signature` header), the server's tests, the per-channel JSON format, and the publish script's checks (refuses to publish if the fingerprint doesn't match any build on that channel).

## Questions for you

1. Is "silent, takes effect next time the app opens, with an 'apply now' flag for urgent fixes" right?
2. One server for all channels at `updates.manchestergents.com`, or a separate dev address?
