// The publish tool's logic (scripts/ota/lib.mjs): manifests, signing,
// pointers, rollback, uploads and clean-up. Keys here are throwaway ones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { pointerKey } from '../src/keys.js';
import {
  KEEP_UPDATES,
  assertKeyMatchesCertificate,
  buildManifest,
  buildRollBackDirective,
  collectGarbage,
  contentTypeFor,
  entryAssetKeys,
  hashOf,
  nextPointer,
  readPointer,
  rollbackManifest,
  sign,
  signedEntry,
  uploadAssets,
  writePointer
} from '../../scripts/ota/lib.mjs';
import { fakeStorage } from './helpers.js';
import { throwawayCertificate } from './keys.js';

const FILES = {
  '_expo/static/js/ios/entry-1.hbc': Buffer.from('bytecode for ios'),
  '_expo/static/js/android/entry-2.hbc': Buffer.from('bytecode for android'),
  'assets/aaa': Buffer.from('png one'),
  'assets/bbb': Buffer.from('font'),
  'assets/ccc': Buffer.from('png one') // same contents as aaa
};
const readFile = async (p) => {
  if (!FILES[p]) throw new Error(`no ${p}`);
  return FILES[p];
};
const exportMetadata = {
  version: 0,
  bundler: 'metro',
  fileMetadata: {
    ios: {
      bundle: '_expo/static/js/ios/entry-1.hbc',
      assets: [
        { path: 'assets/aaa', ext: 'png' },
        { path: 'assets/bbb', ext: 'ttf' },
        { path: 'assets/ccc', ext: 'png' }
      ]
    },
    android: { bundle: '_expo/static/js/android/entry-2.hbc', assets: [{ path: 'assets/aaa', ext: 'png' }] }
  }
};
const expoClient = { name: 'MCR Gents', slug: 'manchester-gents', updates: { url: 'https://updates.manchestergents.com/manifest' } };

const build = (over = {}) =>
  buildManifest({
    platform: 'ios',
    exportMetadata,
    readFile,
    runtimeVersion: 'rt1',
    expoClient,
    assetBaseUrl: 'https://updates.manchestergents.com/',
    ...over
  });

test('builds a protocol manifest from expo export output', async () => {
  const { manifest, uploads } = await build({ message: 'Fix the RSVP button', urgent: true, id: 'id-1', createdAt: '2026-12-22T09:00:00.000Z' });
  assert.equal(manifest.id, 'id-1');
  assert.equal(manifest.createdAt, '2026-12-22T09:00:00.000Z');
  assert.equal(manifest.runtimeVersion, 'rt1');
  const h = hashOf(FILES['_expo/static/js/ios/entry-1.hbc']);
  assert.match(h, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(manifest.launchAsset, {
    hash: h,
    key: h,
    contentType: 'application/javascript',
    fileExtension: '.bundle',
    url: `https://updates.manchestergents.com/assets/${h}`
  });
  assert.equal(manifest.assets.length, 3);
  assert.deepEqual(
    manifest.assets.map((a) => [a.contentType, a.fileExtension]),
    [
      ['image/png', '.png'],
      ['font/ttf', '.ttf'],
      ['image/png', '.png']
    ]
  );
  for (const a of manifest.assets) {
    assert.match(a.hash, /^[A-Za-z0-9_-]{43}$/);
    assert.equal(a.url, `https://updates.manchestergents.com/assets/${a.hash}`);
  }
  assert.deepEqual(manifest.metadata, { message: 'Fix the RSVP button', urgent: true });
  assert.deepEqual(manifest.extra, { expoClient });
  // Same contents uploaded once.
  assert.equal(uploads.length, 3);
  assert.deepEqual(new Set(uploads.map((u) => u.key)), new Set([h, manifest.assets[0].hash, manifest.assets[1].hash]));
});

// expo-asset finds a downloaded file by the MD5 that Metro wrote into the
// bundle. Any other key and the app can't see a file its build didn't ship: a
// new font then leaves it on a blank screen.
test('each font and picture is keyed by its MD5, as the app looks it up', async () => {
  const { manifest } = await build();
  assert.deepEqual(
    manifest.assets.map((a) => a.key),
    ['assets/aaa', 'assets/bbb', 'assets/ccc'].map((p) => crypto.createHash('md5').update(FILES[p]).digest('hex'))
  );
});

test('a fresh id and time each publish; a uuid id', async () => {
  const a = (await build()).manifest;
  const b = (await build()).manifest;
  assert.notEqual(a.id, b.id);
  assert.match(a.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(!Number.isNaN(Date.parse(a.createdAt)));
  assert.equal(a.metadata.urgent, false);
});

test('refuses an export without the platform', async () => {
  await assert.rejects(build({ platform: 'android', exportMetadata: { fileMetadata: { ios: exportMetadata.fileMetadata.ios } } }), /no android bundle/);
});

test('content types by extension', () => {
  assert.equal(contentTypeFor('PNG'), 'image/png');
  assert.equal(contentTypeFor('otf'), 'font/otf');
  assert.equal(contentTypeFor('jpg'), 'image/jpeg');
  assert.equal(contentTypeFor('weird'), 'application/octet-stream');
});

test('signs with rsa-v1_5-sha256; the certificate verifies it', async () => {
  const { privateKeyPem, certificatePem } = throwawayCertificate();
  const { manifest } = await build();
  const entry = signedEntry({ kind: 'manifest', object: manifest, privateKeyPem, message: 'm' });
  assert.equal(entry.body, JSON.stringify(manifest));
  assert.equal(entry.id, manifest.id);
  const m = /^sig="([A-Za-z0-9+/=]+)", keyid="main", alg="rsa-v1_5-sha256"$/.exec(entry.signature);
  assert.ok(m, entry.signature);
  const publicKey = new crypto.X509Certificate(certificatePem).publicKey;
  assert.ok(crypto.verify('sha256', Buffer.from(entry.body), { key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING }, Buffer.from(m[1], 'base64')));
  // One changed byte and it no longer verifies.
  assert.ok(!crypto.verify('sha256', Buffer.from(entry.body + ' '), publicKey, Buffer.from(m[1], 'base64')));
});

test('a key that is not the certificate’s is refused', () => {
  const a = throwawayCertificate();
  const b = throwawayCertificate();
  assert.doesNotThrow(() => assertKeyMatchesCertificate(a.privateKeyPem, a.certificatePem));
  assert.throws(() => assertKeyMatchesCertificate(b.privateKeyPem, a.certificatePem), /does not match/);
});

test('the roll-back directive is signed too', () => {
  const { privateKeyPem, certificatePem } = throwawayCertificate();
  const d = buildRollBackDirective({ commitTime: '2026-12-22T12:00:00.000Z' });
  assert.deepEqual(d, { type: 'rollBackToEmbedded', parameters: { commitTime: '2026-12-22T12:00:00.000Z' } });
  const entry = signedEntry({ kind: 'directive', object: d, privateKeyPem });
  assert.equal(entry.kind, 'directive');
  assert.equal(entry.createdAt, '2026-12-22T12:00:00.000Z');
  const sig = /sig="([^"]+)"/.exec(entry.signature)[1];
  assert.ok(crypto.verify('sha256', Buffer.from(entry.body), new crypto.X509Certificate(certificatePem).publicKey, Buffer.from(sig, 'base64')));
});

test('sign() is deterministic for the same key and text', () => {
  const { privateKeyPem } = throwawayCertificate();
  assert.equal(sign('abc', privateKeyPem), sign('abc', privateKeyPem));
});

const fakeEntry = (id, kind = 'manifest', keys = []) => ({
  kind,
  id,
  createdAt: '2026-12-22T00:00:00.000Z',
  body: JSON.stringify({
    id,
    launchAsset: keys[0] ? { hash: keys[0], key: keys[0] } : undefined,
    assets: keys.slice(1).map((key) => ({ hash: key, key })),
    metadata: { message: id }
  }),
  signature: 'sig="x"'
});

test('pointer: new entry goes live, older ones move to history, 10 kept', () => {
  let p = null;
  for (let i = 1; i <= 13; i++) p = nextPointer(p, fakeEntry(`u${i}`));
  assert.equal(p.current.id, 'u13');
  assert.deepEqual(
    p.history.map((e) => e.id),
    ['u12', 'u11', 'u10', 'u9', 'u8', 'u7', 'u6', 'u5', 'u4']
  );
  assert.equal(1 + p.history.length, KEEP_UPDATES);
  assert.equal(p.schema, 1);
});

test('rollback republishes the earlier update with a new id and time', () => {
  const { privateKeyPem } = throwawayCertificate();
  let p = nextPointer(null, fakeEntry('good'));
  p = nextPointer(p, fakeEntry('bad'));
  const { manifest, target } = rollbackManifest(p, { id: 'new-id', createdAt: '2026-12-23T00:00:00.000Z' });
  assert.equal(target.id, 'good');
  assert.equal(manifest.id, 'new-id');
  assert.equal(manifest.createdAt, '2026-12-23T00:00:00.000Z');
  assert.deepEqual(manifest.metadata, { message: 'good', urgent: false, copyOf: 'good' });
  p = nextPointer(p, signedEntry({ kind: 'manifest', object: manifest, privateKeyPem, copyOf: target.id }));
  assert.equal(p.current.copyOf, 'good');
  assert.deepEqual(
    p.history.map((e) => e.id),
    ['bad', 'good']
  );
  // --to an id; urgent carried through.
  const again = rollbackManifest(p, { to: 'bad', urgent: true });
  assert.equal(again.target.id, 'bad');
  assert.equal(again.manifest.metadata.urgent, true);
  assert.throws(() => rollbackManifest(p, { to: 'nope' }), /isn't in this pointer/);
});

test('rollback skips directives and needs something to go back to', () => {
  let p = nextPointer(null, fakeEntry('only'));
  assert.throws(() => rollbackManifest(p), /no earlier update/);
  p = nextPointer(p, fakeEntry('d1', 'directive'));
  assert.equal(rollbackManifest(p).target.id, 'only');
  assert.throws(() => rollbackManifest(p, { to: 'd1' }), /directive/);
});

test('uploads only what the bucket lacks, pointer last is the caller’s job', async () => {
  const storage = fakeStorage();
  const { manifest, uploads } = await build();
  storage.set(`assets/${manifest.launchAsset.hash}`, FILES['_expo/static/js/ios/entry-1.hbc'], { contentType: 'application/javascript' });
  const r = await uploadAssets(storage, uploads, readFile);
  assert.deepEqual(r, { uploaded: 2, skipped: 1 });
  for (const u of uploads) assert.ok(storage.objects.has(`assets/${u.key}`));
  assert.equal(storage.objects.get(`assets/${manifest.assets[1].hash}`).contentType, 'font/ttf');
  // Second run: nothing to do.
  assert.deepEqual(await uploadAssets(storage, uploads, readFile), { uploaded: 0, skipped: 3 });
});

test('upload refuses a file whose contents changed since the manifest was built', async () => {
  const { uploads } = await build();
  await assert.rejects(
    uploadAssets(fakeStorage(), uploads, async () => Buffer.from('tampered')),
    /changed while publishing/
  );
});

test('pointer read/write round trip', async () => {
  const storage = fakeStorage();
  const key = pointerKey('uat', 'android', 'rt1');
  assert.equal(await readPointer(storage, key), null);
  const p = nextPointer(null, fakeEntry('u1'));
  await writePointer(storage, key, p);
  assert.deepEqual(await readPointer(storage, key), p);
  assert.equal(storage.objects.get(key).contentType, 'application/json');
});

test('clean-up deletes only old assets that no pointer uses', async () => {
  const storage = fakeStorage();
  const DAY = 86_400_000;
  const now = Date.parse('2026-12-30T00:00:00Z');
  const old = new Date(now - 8 * DAY);
  const fresh = new Date(now - 1 * DAY);
  const k = (c) => c.repeat(43);
  for (const [c, when] of [
    ['a', old],
    ['b', old],
    ['c', old],
    ['d', fresh],
    ['e', old]
  ])
    storage.set(`assets/${k(c)}`, c, { lastModified: when });
  // a: current on one pointer; b: in another pointer's history; c, e: unused and old; d: unused but new.
  await writePointer(storage, pointerKey('production', 'ios', 'rt1'), nextPointer(null, fakeEntry('u1', 'manifest', [k('a')])));
  await writePointer(
    storage,
    pointerKey('uat', 'android', 'rt2'),
    nextPointer(nextPointer(null, fakeEntry('u2', 'manifest', [k('x'), k('b')])), fakeEntry('d', 'directive'))
  );

  const dry = await collectGarbage(storage, { now, dryRun: true });
  assert.deepEqual(dry.deleted.sort(), [`assets/${k('c')}`, `assets/${k('e')}`]);
  assert.ok(storage.objects.has(`assets/${k('c')}`), 'dry run deletes nothing');

  await collectGarbage(storage, { now });
  assert.deepEqual([...storage.objects.keys()].filter((key) => key.startsWith('assets/')).sort(), [`assets/${k('a')}`, `assets/${k('b')}`, `assets/${k('d')}`]);
});

test('clean-up keeps every file of a published update, and of one it was rolled back to', async () => {
  const { privateKeyPem } = throwawayCertificate();
  const storage = fakeStorage();
  const now = Date.parse('2026-12-30T00:00:00Z');
  const { manifest, uploads } = await build();
  for (const u of uploads) storage.set(`assets/${u.key}`, FILES[u.path], { lastModified: new Date(0) });
  const live = nextPointer(null, signedEntry({ kind: 'manifest', object: manifest, privateKeyPem }));
  await writePointer(storage, pointerKey('production', 'ios', 'rt1'), live);
  assert.deepEqual((await collectGarbage(storage, { now })).deleted, []);

  const back = rollbackManifest(live, { to: manifest.id }).manifest;
  await writePointer(storage, pointerKey('production', 'ios', 'rt1'), nextPointer(null, signedEntry({ kind: 'manifest', object: back, privateKeyPem })));
  assert.deepEqual((await collectGarbage(storage, { now })).deleted, []);
});

test('entryAssetKeys: launch asset and assets; nothing for directives', () => {
  const k = 'Z'.repeat(43);
  assert.deepEqual(entryAssetKeys(fakeEntry('u', 'manifest', [k, k])), [k, k]);
  assert.deepEqual(entryAssetKeys(fakeEntry('d', 'directive')), []);
});
