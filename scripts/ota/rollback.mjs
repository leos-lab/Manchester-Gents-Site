#!/usr/bin/env node
// Rolls a channel back: to an earlier update (republished as a new one, since
// phones only move forward) or to the version built into the app.
// See docs/ota-updates.md.
import { pointerKey } from '../../update-server/src/keys.js';
import { args, channelEnv, die, platformsOf, privateKey, runtimeVersionFor, storage } from './cli.mjs';
import { buildRollBackDirective, nextPointer, readPointer, rollbackManifest, signedEntry, writePointer } from './lib.mjs';

const USAGE = `Usage: node scripts/ota/rollback.mjs --channel development|uat|production --platform ios|android|all [options]
  (no option)        go back to the update that was live before the current one
  --to <updateId>    go back to that update (one platform at a time; see --list)
  --embedded         go back to the version built into the app
  --list             show the current update and the history, change nothing
  --runtime <ver>    the runtime version (default: this checkout's fingerprint)
  --urgent           phones reload when they next come back to the app after 30 s away
  --message "..."
Env: R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, OTA_PRIVATE_KEY_PATH`;

const opts = args(
  {
    channel: { type: 'string' },
    platform: { type: 'string' },
    to: { type: 'string' },
    embedded: { type: 'boolean', default: false },
    list: { type: 'boolean', default: false },
    runtime: { type: 'string' },
    urgent: { type: 'boolean', default: false },
    message: { type: 'string' }
  },
  USAGE
);
if (opts.to && opts.embedded) die('use --to or --embedded, not both');
if (opts.to && opts.platform === 'all') die('--to names one update, so give one --platform');

const bucket = storage();
const key = opts.list ? null : privateKey();
const env = channelEnv(opts.channel);

try {
  for (const platform of platformsOf(opts.platform)) {
    const runtimeVersion = opts.runtime || (await runtimeVersionFor(platform, env));
    const pk = pointerKey(opts.channel, platform, runtimeVersion);
    const pointer = await readPointer(bucket, pk);
    if (opts.list) {
      console.log(`${opts.channel} / ${platform} / ${runtimeVersion}`);
      if (!pointer?.current) console.log('  nothing published');
      for (const [i, e] of [pointer?.current, ...(pointer?.history || [])].filter(Boolean).entries()) {
        const what = e.kind === 'directive' ? 'built-in version' : `update ${e.id}`;
        console.log(
          `  ${i === 0 ? 'live' : '    '}  ${e.createdAt}  ${what}${e.urgent ? ' (urgent)' : ''}${e.copyOf ? ` (copy of ${e.copyOf})` : ''}${e.message ? `  ${e.message}` : ''}`
        );
      }
      continue;
    }
    if (!pointer?.current) die(`nothing is published for ${opts.channel} / ${platform} / runtime ${runtimeVersion} (try --list or --runtime)`);
    let entry;
    if (opts.embedded) {
      entry = signedEntry({
        kind: 'directive',
        object: buildRollBackDirective(),
        privateKeyPem: key,
        message: opts.message ?? 'back to the built-in version',
        urgent: opts.urgent
      });
    } else {
      const { manifest, target } = rollbackManifest(pointer, { to: opts.to, urgent: opts.urgent, message: opts.message });
      entry = signedEntry({
        kind: 'manifest',
        object: manifest,
        privateKeyPem: key,
        message: manifest.metadata.message,
        urgent: opts.urgent,
        copyOf: target.id
      });
    }
    await writePointer(bucket, pk, nextPointer(pointer, entry));
    console.log(
      `${platform}: ${opts.embedded ? 'rolled back to the built-in version' : `rolled back to ${entry.copyOf} as update ${entry.id}`} (runtime ${runtimeVersion})`
    );
  }
} catch (e) {
  die(e.message);
}
