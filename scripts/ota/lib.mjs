// The publish and rollback tool's logic, kept free of the CLI so it can be
// tested (update-server/test/publish.test.js). See docs/ota-updates.md.
import crypto from 'node:crypto';
import { assetObjectKey, emptyPointer, isAssetKey } from '../../update-server/src/keys.js';
import { readBody } from '../../update-server/src/r2.js';

export const KEEP_UPDATES = 10; // per pointer: the current one and nine before it
export const GC_GRACE_MS = 7 * 24 * 60 * 60 * 1000; // an unreferenced asset is kept this long
export const CODE_SIGNING_KEY_ID = 'main';

export const hashOf = (bytes) => crypto.createHash('sha256').update(bytes).digest('base64url');
// The name the app looks a font or picture up by: Metro writes each file's MD5
// into the bundle, and expo-asset asks expo-updates for the file with that key.
const appKeyOf = (bytes) => crypto.createHash('md5').update(bytes).digest('hex');

const CONTENT_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2',
  json: 'application/json',
  js: 'application/javascript',
  hbc: 'application/javascript',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
  lottie: 'application/json'
};
export const contentTypeFor = (ext) => CONTENT_TYPES[String(ext).toLowerCase()] || 'application/octet-stream';

// The Expo Updates manifest for one platform's `expo export` output.
// exportMetadata: dist/metadata.json; readFile(relativePath) -> Buffer.
// Returns the manifest and the files to upload ({ key, path, contentType }).
export async function buildManifest({
  platform,
  exportMetadata,
  readFile,
  runtimeVersion,
  expoClient,
  assetBaseUrl,
  message = '',
  urgent = false,
  id = crypto.randomUUID(),
  createdAt = new Date().toISOString()
}) {
  const files = exportMetadata?.fileMetadata?.[platform];
  if (!files?.bundle) throw new Error(`the export has no ${platform} bundle`);
  const base = assetBaseUrl.replace(/\/+$/, '');
  const uploads = new Map();
  // Files are stored, fetched and checked by SHA-256; `keyOf` only names them
  // for the app.
  const describe = async (relPath, ext, contentType, keyOf = hashOf) => {
    const bytes = await readFile(relPath);
    const hash = hashOf(bytes);
    if (!uploads.has(hash)) uploads.set(hash, { key: hash, path: relPath, contentType, size: bytes.length });
    return { hash, key: keyOf(bytes), contentType, fileExtension: `.${ext}`, url: `${base}/assets/${hash}` };
  };
  const launchAsset = await describe(files.bundle, 'bundle', 'application/javascript');
  const assets = [];
  for (const a of files.assets || []) assets.push(await describe(a.path, a.ext, contentTypeFor(a.ext), appKeyOf));
  const manifest = {
    id,
    createdAt,
    runtimeVersion,
    launchAsset,
    assets,
    metadata: { message, urgent: Boolean(urgent) },
    extra: { expoClient }
  };
  return { manifest, uploads: [...uploads.values()] };
}

// expo-updates' rollBackToEmbedded directive: phones go back to the update
// built into the app, if it's newer than commitTime's update they run.
export const buildRollBackDirective = ({ commitTime = new Date().toISOString() } = {}) => ({ type: 'rollBackToEmbedded', parameters: { commitTime } });

// rsa-v1_5-sha256 over the exact text, as an expo-signature header value
// (a structured-header dictionary, the same fields expo's own CLI sends).
export function sign(text, privateKeyPem, keyid = CODE_SIGNING_KEY_ID) {
  const sig = crypto.sign('sha256', Buffer.from(text, 'utf8'), { key: privateKeyPem, padding: crypto.constants.RSA_PKCS1_PADDING }).toString('base64');
  return `sig="${sig}", keyid="${keyid}", alg="rsa-v1_5-sha256"`;
}

// Throws unless the private key belongs to the app's certificate, so a wrong
// key never publishes updates that every phone would reject.
export function assertKeyMatchesCertificate(privateKeyPem, certificatePem) {
  const cert = new crypto.X509Certificate(certificatePem);
  const fromKey = crypto.createPublicKey(crypto.createPrivateKey(privateKeyPem)).export({ type: 'spki', format: 'der' });
  const fromCert = cert.publicKey.export({ type: 'spki', format: 'der' });
  if (!fromKey.equals(fromCert)) throw new Error('the private key does not match mobile/certs/ota-certificate.pem');
  if (new Date(cert.validTo) < new Date()) throw new Error(`the certificate expired on ${cert.validTo}`);
}

// A signed pointer entry for a manifest or directive object.
export function signedEntry({ kind, object, privateKeyPem, message = '', urgent = false, copyOf }) {
  const body = JSON.stringify(object);
  const entry = {
    kind,
    id: kind === 'manifest' ? object.id : crypto.randomUUID(),
    createdAt: kind === 'manifest' ? object.createdAt : object.parameters.commitTime,
    body,
    signature: sign(body, privateKeyPem),
    message,
    urgent: Boolean(urgent)
  };
  if (copyOf) entry.copyOf = copyOf;
  return entry;
}

// The pointer after `entry` goes live: it becomes current, the old current
// goes to the top of the history, and only KEEP_UPDATES entries are kept.
export function nextPointer(prev, entry, keep = KEEP_UPDATES) {
  const p = prev || emptyPointer();
  const history = [p.current, ...(p.history || [])].filter(Boolean).slice(0, keep - 1);
  return { schema: 1, current: entry, history };
}

// Rolling back to an earlier update republishes it with a new id and
// createdAt: phones only move to an update newer than the one they run.
// `to`: an update id from the pointer; default: the update that was live
// before the current one.
export function rollbackManifest(pointer, { to, urgent = false, message, id = crypto.randomUUID(), createdAt = new Date().toISOString() } = {}) {
  const entries = [pointer?.current, ...(pointer?.history || [])].filter(Boolean);
  let target;
  if (to) {
    target = entries.find((e) => e.id === to);
    if (!target) throw new Error(`update ${to} isn't in this pointer's last ${KEEP_UPDATES}`);
    if (target.kind !== 'manifest') throw new Error(`${to} is a roll-back directive, not an update (use --embedded)`);
  } else {
    target = entries.slice(1).find((e) => e.kind === 'manifest');
    if (!target) throw new Error('there is no earlier update to roll back to (use --embedded for the built-in one)');
  }
  const old = JSON.parse(target.body);
  return {
    manifest: {
      ...old,
      id,
      createdAt,
      metadata: { ...old.metadata, message: message ?? old.metadata?.message ?? '', urgent: Boolean(urgent), copyOf: target.id }
    },
    target
  };
}

// The stored files an entry's manifest uses, by SHA-256. Read from `hash`, not
// `key`: a font or picture's key is its MD5, and clean-up would then take it
// for unused and delete it.
export function entryAssetKeys(entry) {
  if (entry?.kind !== 'manifest') return [];
  const m = JSON.parse(entry.body);
  return [m.launchAsset, ...(m.assets || [])].map((a) => a?.hash).filter(isAssetKey);
}

// Storage helpers ----------------------------------------------------------

export async function readPointer(storage, key) {
  const obj = await storage.get(key);
  return obj ? JSON.parse((await readBody(obj.body)).toString('utf8')) : null;
}

export async function writePointer(storage, key, pointer) {
  await storage.put(key, Buffer.from(JSON.stringify(pointer, null, 2)), { contentType: 'application/json', cacheControl: 'no-store' });
}

// Uploads the files the bucket doesn't have yet. Returns { uploaded, skipped }.
export async function uploadAssets(storage, uploads, readFile) {
  let uploaded = 0;
  let skipped = 0;
  for (const u of uploads) {
    const key = assetObjectKey(u.key);
    if (await storage.head(key)) {
      skipped++;
      continue;
    }
    const bytes = await readFile(u.path);
    if (hashOf(bytes) !== u.key) throw new Error(`${u.path} changed while publishing`);
    await storage.put(key, bytes, { contentType: u.contentType, cacheControl: 'public, max-age=31536000, immutable' });
    uploaded++;
  }
  return { uploaded, skipped };
}

// Deletes assets that no pointer (current or history, any channel, platform or
// runtime) uses and that are older than graceMs, so a publish that is still
// uploading, or a phone part-way through a download, is never cut short.
export async function collectGarbage(storage, { now = Date.now(), graceMs = GC_GRACE_MS, dryRun = false } = {}) {
  const pointers = (await storage.list('channels/')).filter((o) => o.key.endsWith('.json'));
  const used = new Set();
  for (const p of pointers) {
    const pointer = await readPointer(storage, p.key);
    for (const e of [pointer?.current, ...(pointer?.history || [])]) for (const k of entryAssetKeys(e)) used.add(k);
  }
  const unused = (await storage.list('assets/')).filter((o) => !used.has(o.key.slice('assets/'.length)) && now - o.lastModified.getTime() > graceMs);
  if (!dryRun) for (const o of unused) await storage.delete(o.key);
  return { deleted: unused.map((o) => o.key), kept: used.size };
}
