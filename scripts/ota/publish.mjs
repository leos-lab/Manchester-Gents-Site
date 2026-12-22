#!/usr/bin/env node
// Publishes the app's current JavaScript as an over-the-air update.
// See docs/ota-updates.md.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pointerKey } from '../../update-server/src/keys.js';
import { args, channelEnv, die, platformsOf, privateKey, publicConfig, run, runtimeVersionFor, storage } from './cli.mjs';
import { buildManifest, collectGarbage, nextPointer, readPointer, signedEntry, uploadAssets, writePointer } from './lib.mjs';

const USAGE = `Usage: node scripts/ota/publish.mjs --channel development|uat|production [options]
  --platform ios|android|all   default: all
  --message "..."              shown in rollback --list
  --urgent                     phones reload when they next come back to the app after 30 s away
  --dry-run                    export, sign and write the manifests to the output folder; no upload
  --output-dir <dir>           where expo export writes (default: a temporary folder)
  --no-gc                      don't delete old unused assets afterwards
  --verbose                    show expo's output
Env: R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET (default mg-app-updates),
     OTA_PRIVATE_KEY_PATH (default ~/.config/mg-ota/private-key.pem)`;

const opts = args(
  {
    channel: { type: 'string' },
    platform: { type: 'string', default: 'all' },
    message: { type: 'string', default: '' },
    urgent: { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
    'output-dir': { type: 'string' },
    'no-gc': { type: 'boolean', default: false },
    verbose: { type: 'boolean', default: false }
  },
  USAGE
);

const dryRun = opts['dry-run'];
const platforms = platformsOf(opts.platform);
const key = privateKey();
const bucket = dryRun ? null : storage();
const env = channelEnv(opts.channel);
const outDir = path.resolve(opts['output-dir'] || (await fs.mkdtemp(path.join(os.tmpdir(), 'mg-ota-'))));

try {
  console.log(`exporting ${platforms.join(' + ')} for ${opts.channel}…`);
  await run('npx', ['expo', 'export', ...platforms.flatMap((p) => ['--platform', p]), '--output-dir', outDir], { env, verbose: opts.verbose });
  const exportMetadata = JSON.parse(await fs.readFile(path.join(outDir, 'metadata.json'), 'utf8'));
  const expoClient = await publicConfig(env);
  const channelHeader = expoClient.updates?.requestHeaders?.['expo-channel-name'];
  if (channelHeader !== opts.channel)
    die(`the app config's channel is ${channelHeader}, not ${opts.channel} (check APP_VARIANT handling in mobile/app.config.js)`);
  const assetBaseUrl = new URL(expoClient.updates.url).origin;
  const readFile = (rel) => fs.readFile(path.join(outDir, rel));

  const prepared = [];
  for (const platform of platforms) {
    const runtimeVersion = await runtimeVersionFor(platform, env);
    const { manifest, uploads } = await buildManifest({
      platform,
      exportMetadata,
      readFile,
      runtimeVersion,
      expoClient,
      assetBaseUrl,
      message: opts.message,
      urgent: opts.urgent
    });
    const entry = signedEntry({ kind: 'manifest', object: manifest, privateKeyPem: key, message: opts.message, urgent: opts.urgent });
    prepared.push({ platform, runtimeVersion, manifest, uploads, entry, pointer: pointerKey(opts.channel, platform, runtimeVersion) });
  }

  if (dryRun) {
    for (const p of prepared) {
      const file = path.join(outDir, `manifest-${p.platform}.json`);
      await fs.writeFile(file, p.entry.body);
      await fs.writeFile(`${file}.sig`, p.entry.signature);
      console.log(`${p.platform}: runtime ${p.runtimeVersion}, ${p.uploads.length} files, update ${p.manifest.id} (dry run: ${file})`);
    }
    process.exit(0);
  }

  // Files first, pointers last: a phone never sees a manifest whose files
  // aren't there yet.
  for (const p of prepared) {
    const { uploaded, skipped } = await uploadAssets(bucket, p.uploads, readFile);
    console.log(`${p.platform}: ${uploaded} files uploaded, ${skipped} already there`);
  }
  for (const p of prepared) {
    const prev = await readPointer(bucket, p.pointer);
    if (!prev) console.log(`${p.platform}: first update for runtime ${p.runtimeVersion} on ${opts.channel}; only builds with this runtime version get it`);
    await writePointer(bucket, p.pointer, nextPointer(prev, p.entry));
    console.log(`${p.platform}: published update ${p.manifest.id} (runtime ${p.runtimeVersion}${opts.urgent ? ', urgent' : ''})`);
  }

  if (!opts['no-gc']) {
    const { deleted } = await collectGarbage(bucket);
    if (deleted.length) console.log(`removed ${deleted.length} unused files older than 7 days`);
  }
} catch (e) {
  die(e.message);
} finally {
  if (!opts['output-dir'] && !dryRun) await fs.rm(outDir, { recursive: true, force: true }).catch(() => {});
}
