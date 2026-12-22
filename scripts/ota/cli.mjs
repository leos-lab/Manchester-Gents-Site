// What publish.mjs and rollback.mjs share: arguments, the app's per-channel
// environment, expo CLI calls, the signing key and R2. See docs/ota-updates.md.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { CHANNELS, PLATFORMS } from '../../update-server/src/keys.js';
import { r2FromEnv } from '../../update-server/src/r2.js';
import { assertKeyMatchesCertificate } from './lib.mjs';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const MOBILE = path.join(REPO, 'mobile');
export const CERTIFICATE = path.join(MOBILE, 'certs/ota-certificate.pem');
export const DEFAULT_KEY_PATH = path.join(os.homedir(), '.config/mg-ota/private-key.pem');

// Variables that change the app config, and so the runtime version: an update
// published with a different value than the build won't reach that build.
const CONFIG_ENV = ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_CHAT_URL', 'OTA_URL', 'APPLE_TEAM_ID', 'EAS_PROJECT_ID', 'GOOGLE_SERVICES_JSON'];

export function args(options, usage) {
  let parsed;
  try {
    parsed = parseArgs({ options: { ...options, help: { type: 'boolean', short: 'h' } }, allowPositionals: false });
  } catch (e) {
    die(`${e.message}\n\n${usage}`);
  }
  if (parsed.values.help) {
    console.log(usage);
    process.exit(0);
  }
  const v = parsed.values;
  if (!CHANNELS.includes(v.channel)) die(`--channel must be one of ${CHANNELS.join(', ')}\n\n${usage}`);
  if (v.platform !== 'all' && !PLATFORMS.includes(v.platform)) die(`--platform must be ios, android or all\n\n${usage}`);
  return v;
}

export const platformsOf = (p) => (p === 'all' ? PLATFORMS : [p]);

export function die(msg) {
  console.error(`error: ${msg}`);
  process.exit(1);
}

// The app's environment for a channel: the APP_VARIANT its builds use.
export function channelEnv(channel) {
  const env = { ...process.env };
  delete env.APP_VARIANT;
  if (channel === 'development') env.APP_VARIANT = 'development';
  if (channel === 'uat') env.APP_VARIANT = 'uat';
  const set = CONFIG_ENV.filter((k) => env[k]);
  if (set.length) console.warn(`note: ${set.join(', ')} set; the builds must have been made with the same values or they won't get this update`);
  return env;
}

// Runs a command in mobile/. Output is captured and shown only on failure
// (or always with verbose).
export function run(cmd, argv, { env, verbose = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, argv, { cwd: MOBILE, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => {
      out += d;
      if (verbose) process.stderr.write(d);
    });
    child.stderr.on('data', (d) => {
      err += d;
      if (verbose) process.stderr.write(d);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) return resolve(out);
      if (!verbose) process.stderr.write(out.slice(-4000) + err.slice(-4000));
      reject(new Error(`${cmd} ${argv.join(' ')} exited with ${code}`));
    });
  });
}

const lastJson = (out) => {
  const line = out
    .trim()
    .split('\n')
    .reverse()
    .find((l) => l.trim().startsWith('{'));
  if (!line) throw new Error('no JSON in the output');
  return JSON.parse(line);
};

// The fingerprint, exactly as the native build computes it.
export async function runtimeVersionFor(platform, env) {
  const out = await run('npx', ['expo-updates', 'runtimeversion:resolve', '--platform', platform], { env });
  const { runtimeVersion } = lastJson(out);
  if (!runtimeVersion) throw new Error(`expo-updates resolved no runtime version for ${platform}`);
  return runtimeVersion;
}

// The public app config: what Constants.expoConfig is in the update.
export async function publicConfig(env) {
  const out = await run('npx', ['expo', 'config', '--type', 'public', '--json'], { env });
  return JSON.parse(out.slice(out.indexOf('{')));
}

export function privateKey() {
  const keyPath = process.env.OTA_PRIVATE_KEY_PATH || DEFAULT_KEY_PATH;
  let pem;
  try {
    pem = fs.readFileSync(keyPath, 'utf8');
  } catch {
    die(`no signing key at ${keyPath} (set OTA_PRIVATE_KEY_PATH; see docs/ota-updates.md)`);
  }
  if ((fs.statSync(keyPath).mode & 0o077) !== 0) console.warn(`note: ${keyPath} is readable by other users; chmod 600 it`);
  try {
    assertKeyMatchesCertificate(pem, fs.readFileSync(CERTIFICATE, 'utf8'));
  } catch (e) {
    die(e.message);
  }
  return pem;
}

export function storage() {
  const missing = ['R2_ENDPOINT', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'].filter((k) => !process.env[k]);
  if (missing.length) die(`${missing.join(', ')} not set (see docs/ota-updates.md for where they come from)`);
  return r2FromEnv(process.env);
}
