# App updates over the air (self-hosted)

Fixes to the app's JavaScript and images reach members without a store review and without EAS. The design is in
`docs/superpowers/specs/2026-12-21-ota-updates-design.md`; this page covers how it works and how to run it.

## How it works

```
Mac: npm run ota:publish ──(expo export, sign with the private key)──► R2 bucket mg-app-updates
                                                                        ├─ assets/<sha256>              files, never changed
                                                                        └─ channels/<channel>/<platform>/<runtime>.json   the "pointer"
Phone (expo-updates) ──GET /manifest──► update server (VPS, Docker) ──reads pointer (30 s cache)──► R2
                     ──GET /assets/<key>──►                       ──streams the file──────────────► R2
```

- **The app** (`mobile/app.config.js`) has `expo-updates` with `updates.url = https://updates.manchestergents.com/manifest` (`OTA_URL` overrides it at build
  time). Every launch it asks for an update. From the version with `UpdateGate` in, a fresh open shows a short "Just a few tweaks" screen while it
  downloads and reopens on it; an app that was still open gets an "Update ready" pop-up (rules in `mobile/src/lib/appUpdate.js`, design in
  `docs/superpowers/specs/2026-12-23-update-on-open-design.md`). Older versions use it at the **next cold start**, with nothing to see.
- **Channels** come from `APP_VARIANT` and travel in the `expo-channel-name` header: `development` (APP_VARIANT=development, the dev Release builds),
  `uat` (APP_VARIANT=uat) and `production` (APP_VARIANT unset, the store app). They never see each other's updates.
- **Runtime version** is `{ policy: 'fingerprint' }`: a hash of everything native (modules, config plugins, the app config, `patches/`…). An update only reaches
  builds with exactly the same fingerprint, so a JS update can't land on a build whose native code doesn't fit it. Anything native still needs a store build.
- **Signing**: each manifest is signed (RSA, `rsa-v1_5-sha256`, key id `main`) on the Mac when it's published. The app has the certificate built in
  (`mobile/certs/ota-certificate.pem`) and refuses anything not signed by the matching private key. The server stores and passes on the exact signed bytes and
  the `expo-signature` value; **it never has the private key**, so a break-in on the server can't push code to phones.
- **"Apply now"** (`--urgent`): the update's manifest has `metadata.urgent: true`. Once it's downloaded, the app reloads itself (`Updates.reloadAsync()`) the next
  time it comes back to the front after at least 30 s away, unless a chat has unsent text (`mobile/src/lib/urgentUpdate.js`, wired in
  `mobile/src/components/UrgentUpdates.js` from the root layout). It's off in development and Expo Go (`Updates.isEnabled` is false there).
- **If an update crashes on start**, expo-updates goes back to the last version that worked by itself.

### The server (`update-server/`)

Node 22, no dependencies (node:http, node:crypto, fetch; SigV4 for R2 by hand in `src/sigv4.js`).

- `GET /manifest` — Expo Updates protocol v1. Reads `expo-platform` (ios|android), `expo-runtime-version`, `expo-channel-name` (development|uat|production)
  and `expo-protocol-version` (must be 1); anything else is a 400. Answers `multipart/mixed` with one `manifest` part (or a `directive` part for a roll-back to the
  built-in version), each with its `expo-signature`, or **204 when nothing is published** for that channel / platform / runtime. Always sends
  `expo-protocol-version: 1`, `expo-sfv-version: 0`, `cache-control: private, max-age=0`.
- `GET /assets/<key>` — streams a file from R2 with its content type and `cache-control: public, max-age=31536000, immutable`. Keys must be exactly 43
  base64url characters (a sha256), so nothing outside `assets/` can be asked for.
- `GET /health` — `ok`.
- Pointers are cached in memory for 30 s (`POINTER_CACHE_SECONDS`), hits and misses alike: a new publish reaches phones within 30 s. 500 are kept at most, the oldest dropped first.
- Tests: `cd update-server && npm test` (a fake in-memory R2; also covers the publish tool and an end-to-end signature check with expo's own libraries from
  `mobile/node_modules`).

### Counting which update phones are on

Optional, per channel (`src/checks.js`). After a phone has had its reply to `GET /manifest` (an update, a roll-back or a 204), the server notes the check and
posts it in batches to `POST <site>/api/internal/app-checks` on that channel's site. Counting never delays or changes the reply.

**Noted**, one entry per copy of the app (only its latest check in a batch):

| Field | What it is |
|---|---|
| `install` | HMAC-SHA256 of the phone's `EAS-Client-ID` (a random ID made at install) with the channel's secret. One way, and different on each channel |
| `platform`, `runtimeVersion` | as sent |
| `updateId` | `Expo-Current-Update-ID`: what the phone was running **before** this check, or null |
| `builtIn` | it's the version built into the app (`Expo-Embedded-Update-ID` matches) |
| `onLatest` | it's the published update; or the built-in version when nothing is published or it was rolled back |
| `failed` | updates that recently failed to start (`Expo-Recent-Failed-Update-IDs`, five at most) |

With them go the current published update of each platform and runtime in the batch: id, publish time and message.

A phone whose member turned statistics off in the app (`Expo-Extra-Params: stats="off"`) isn't noted. Its `install` code goes in the batch's `off` list instead, and
the site deletes everything it has about that copy. The phone says it at every check, so a lost batch doesn't matter. A site from before `off` ignores the list, and
an update server from before it sends none, so either can be released first. The code can't be guessed: it's made with the channel's secret from a random ID
(122 bits) that only the phone sends, and the site takes the list only with its `ANALYTICS_WRITE_SECRET`.

**Not noted:** the raw install ID, IP address, User-Agent or any other header; asset downloads; refused requests; a check with no install ID; and a phone
whose parameters the server can't read, as they might say "off" (nothing is deleted for those). Every phone still gets its updates.

Batches go every 30 s, or at 200 checks, one request at a time per channel with a 5 s limit. A batch the site doesn't take is dropped (one log line, without
its contents): the phone says it again next time. After a failure nothing is sent on that channel for 30 s. At most 1,000 checks wait per channel, the oldest
dropped first. On `docker compose stop` what's waiting is sent, giving up after 3 s.

`/manifest` is public and needs no sign-in, so anyone can make checks up. **At most 2,000 checks an hour are noted per channel** (every accepted check counts,
including repeats from one phone); the rest of that hour aren't noted, with one log line. Phones get their updates as usual. If real phones ever come near the
limit, raise `hourly` in `src/checks.js`.

**To turn it on for a channel**, set both in the server's `.env` and run `docker compose up -d`:

```
ANALYTICS_URL_UAT=https://<that channel's site>
ANALYTICS_SECRET_UAT=<the same value as that site's ANALYTICS_WRITE_SECRET>
```

Likewise `_DEVELOPMENT` and `_PRODUCTION`. Use a different secret for each site, never written into the repo (the server warns at start-up if two channels share
one). **Changing a channel's secret changes every `install` code**, so each copy of the app counts as a new one, and the old codes still look in use for up to 30
days: take-up reads low until then. **To turn it off** for a channel, empty either
value and run `docker compose up -d` (leave both empty to avoid the warning). The URL must be `https` (`http` only for localhost). A channel with only one of
the two, or a value that isn't valid, isn't counted, and the log says so once at start-up, naming only the channel.

### The pointer file

`channels/<channel>/<platform>/<runtimeVersion>.json`:

```json
{ "schema": 1, "current": { "kind": "manifest", "id": "…", "createdAt": "…", "body": "<exact signed JSON>", "signature": "sig=\"…\", keyid=\"main\", alg=\"rsa-v1_5-sha256\"", "message": "…", "urgent": false }, "history": [ … ] }
```

`kind` is `manifest` or `directive` (roll back to the built-in version). The last 10 entries are kept (current + 9).

## Publishing

From the repo root on the Mac, with the R2 variables in the shell (below):

```sh
npm run ota:publish -- --channel development                 # both platforms
npm run ota:publish -- --channel uat --platform ios --message "Fix the RSVP sheet"
npm run ota:publish -- --channel production --urgent --message "Fix sign-in crash"
npm run ota:publish -- --channel production --dry-run        # export + sign only; writes manifest-<platform>.json; no R2 needed
```

It runs `npx expo export` in `mobile/` with the channel's `APP_VARIANT`, resolves each platform's fingerprint with `npx expo-updates runtimeversion:resolve`
(the same calculation the native build does), builds and signs the manifest (`extra.expoClient` is the resolved public app config), uploads the files R2
doesn't have yet, writes the pointer **last**, and prints the update id. It refuses to run if the private key doesn't match the committed certificate, or if the
config's channel isn't the one asked for.

**New fonts and pictures can go over the air.** In the manifest, a file's `hash` and URL are its SHA-256 (how it's stored, fetched and checked), but a font or
picture's `key` is its **MD5**: that's the name Metro writes into the bundle and the app looks it up by. With any other key the app only finds files its build
already had, and a new font leaves it on the logo screen. Matching keys also let phones copy unchanged files from the build instead of downloading them.

- **Give a new font a new name** in `useFonts` and `mobile/src/theme.js`. Thelorin is also built into the app natively (`expo-font` in `app.config.js`), and on
  iPhone the built-in one wins, so a changed `Thelorin.otf` under the same name doesn't show until a store build.
- **Never publish or roll back with a copy of the tool from before 24 December 2026** (`scripts/ota/lib.mjs` reading `key` in `entryAssetKeys`): its clean-up
  doesn't recognise the MD5 keys and would delete fonts and pictures that are in use.

Afterwards it deletes files in `assets/` that **no** pointer (any channel, platform or runtime, current or history) uses **and** that are older than 7 days, so a
publish still uploading or a phone part-way through a download is never cut short. `--no-gc` skips that.

**Publish from the same setup the builds were made with.** The fingerprint includes the app config, so `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_CHAT_URL`,
`OTA_URL`, `APPLE_TEAM_ID`, `EAS_PROJECT_ID`, `patches/` and the native module versions must all match the build, or the
update goes to a runtime version no build has (it does no harm, it just reaches nobody). The tool says "first update for runtime …" when it creates a new
pointer: if you didn't expect a new runtime, check `npx expo-updates fingerprint:generate` against the build.

## Rolling back

```sh
npm run ota:rollback -- --channel production --platform all --list         # what's live and the history
npm run ota:rollback -- --channel production --platform all                # back to the update before the current one
npm run ota:rollback -- --channel production --platform ios --to <updateId>
npm run ota:rollback -- --channel production --platform all --embedded     # back to the version built into the app
```

Phones only move to an update **newer** than the one they run, so going back to an earlier update republishes it as a copy with a new id and time (re-signed;
`copy of …` in `--list`). `--embedded` publishes a signed `rollBackToEmbedded` directive. Add `--urgent` to have phones switch on their next return to the
app. Publishing a new update afterwards rolls forward as normal. `--runtime <version>` picks a pointer other than this checkout's fingerprint (see `--list`).

## Environment

| Variable | Used by | Value |
|---|---|---|
| `R2_ENDPOINT` | server, tool | `https://<account_id>.eu.r2.cloudflarestorage.com` (EU jurisdiction, path-style, region `auto`) |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | server, tool | R2 API token (the server only needs read on the bucket) |
| `R2_BUCKET` | server, tool | `mg-app-updates` (the default) |
| `OTA_PRIVATE_KEY_PATH` | tool | default `~/.config/mg-ota/private-key.pem` |
| `OTA_URL` | app build | overrides `https://updates.manchestergents.com/manifest` (changes the fingerprint) |
| `PORT`, `POINTER_CACHE_SECONDS` | server | 8080, 30 |
| `ANALYTICS_URL_<CHANNEL>`, `ANALYTICS_SECRET_<CHANNEL>` | server, optional | see "Counting which update phones are on" (`DEVELOPMENT`, `UAT`, `PRODUCTION`) |

The R2 credentials are in 1Password (**Homelab API Keys** → `r2-pinstripe`). Put them in the shell for one session; **never write them to a file in the repo**:

```sh
op1() { ssh leo@192.168.68.27 "opget \"op://Homelab API Keys/r2-pinstripe/$1\""; }
export R2_ACCESS_KEY_ID="$(op1 access_key_id)"
export R2_SECRET_ACCESS_KEY="$(op1 secret_access_key)"
export R2_ENDPOINT="https://$(op1 account_id).eu.r2.cloudflarestorage.com"   # or "$(op1 endpoint)" if that field is already the .eu. one
```

## The signing key

- **Certificate**: `mobile/certs/ota-certificate.pem` (committed). CN "Manchester Gents", made with `npx expo-updates codesigning:generate`, valid 2026-12-22 to
  **2036-12-22**.
- **Private key**: `~/.config/mg-ota/private-key.pem` on Leo's Mac (chmod 600, folder 700; `public-key.pem` next to it). Never in the repo (`private-key.pem`
  is git-ignored). **Save a copy in 1Password (Homelab Env Files)**: without it no more updates can ever be published to builds that have this certificate.
- Changing the certificate changes the fingerprint, so it needs new store builds. A leaked key means anyone with access to R2 or the server could sign code:
  rotate (new key and certificate, new builds) if that ever happens.

## Deploying the server (Hetzner VPS)

One-time:

1. **R2**: create the bucket `mg-app-updates` in the **EU** jurisdiction (private, no public access). Ideally a read-only API token scoped to it for the server;
   the publish tool needs read/write (the existing `r2-pinstripe` token works if its scope covers the bucket).
2. **DNS**: `updates.manchestergents.com` → the VPS (188.245.29.205), however the other VPS sites are published (Caddy with the Cloudflare DNS certificate).
3. **On the VPS**: copy `update-server/` to e.g. `/opt/stacks/mg-updates`, then:

   ```sh
   cd /opt/stacks/mg-updates
   cp .env.example .env && chmod 600 .env    # fill in R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
   docker network inspect edge >/dev/null 2>&1 || docker network create edge
   docker compose up -d --build
   docker compose ps                         # healthy after ~30 s
   ```

   The container has no published port, `mem_limit: 128m` (it idles at ~55 MB RSS) and `restart: unless-stopped`; Caddy must be on the `edge` network.
4. **Caddy** site block:

   ```
   updates.manchestergents.com {
     reverse_proxy updates:8080
   }
   ```

5. **Check**:

   ```sh
   curl -fsS https://updates.manchestergents.com/health                       # ok
   curl -s -o /dev/null -w '%{http_code}\n' https://updates.manchestergents.com/manifest \
     -H 'expo-platform: ios' -H 'expo-runtime-version: none' -H 'expo-channel-name: production' -H 'expo-protocol-version: 1'   # 204
   ```

6. **N100 standby** (the fallback rule): same folder and `.env` in `/opt/stacks/mg-updates`, `docker compose create` (installed, not started). It needs its own
   way in (NPM proxy host to the container) only if it's ever switched on; the data is all in R2, so either copy can serve.

Updating the server later: copy the folder again, `docker compose up -d --build`.

## The first build with updates

Only builds made **after** expo-updates was added can receive updates: the first store builds must come from this config. Updates run in **Release** builds
(debug builds load JS from Metro and have updates off). To try it on the dev channel: make a dev Release build (APP_VARIANT=development), publish with
`--channel development`, then open the app (twice, if its built-in version is from before `UpdateGate`).
