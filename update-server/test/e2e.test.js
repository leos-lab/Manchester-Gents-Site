// Publish -> storage -> server -> what a phone checks, with expo's own
// libraries from mobile/node_modules where they exist: structured-headers
// (the expo-signature parser the native clients port) and
// @expo/code-signing-certificates (expo's signer, node-forge underneath).
// Skipped when mobile/node_modules isn't installed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { pointerKey } from '../src/keys.js';
import {
  assertKeyMatchesCertificate,
  buildManifest,
  nextPointer,
  signedEntry,
  uploadAssets,
  writePointer,
  buildRollBackDirective
} from '../../scripts/ota/lib.mjs';
import { RUNTIME, fakeStorage, parseMultipart, startServer, updateHeaders } from './helpers.js';
import { throwawayCertificate } from './keys.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MOBILE = path.join(REPO, 'mobile');
const requireMobile = createRequire(path.join(MOBILE, 'package.json'));
let sh, csc, forge;
try {
  sh = requireMobile('structured-headers');
  csc = requireMobile('@expo/code-signing-certificates');
  forge = createRequire(requireMobile.resolve('@expo/code-signing-certificates'))('node-forge');
} catch {
  // not installed
}
const skip = !sh || !csc || !forge ? 'mobile/node_modules is not installed' : false;

// What expo-updates does with a manifest part: parse expo-signature as a
// structured-header dictionary, check keyid/alg, verify RSA-SHA256 PKCS#1 v1.5.
function clientVerifies(certificatePem, body, signatureHeader) {
  const dict = sh.parseDictionary(signatureHeader);
  const field = (k) => dict.get(k)?.[0];
  assert.equal(field('keyid'), 'main');
  assert.equal(field('alg'), 'rsa-v1_5-sha256');
  const cert = csc.convertCertificatePEMToCertificate(certificatePem);
  const md = forge.md.sha256.create();
  md.update(body, 'utf8');
  try {
    return cert.publicKey.verify(md.digest().bytes(), forge.util.decode64(field('sig')));
  } catch {
    return false; // forge throws when the signature isn't from this key at all
  }
}

test('a published update reaches a phone signed, with every file matching its hash', { skip }, async () => {
  const { privateKeyPem, certificatePem } = throwawayCertificate('Manchester Gents');
  const files = {
    'bundle.hbc': crypto.randomBytes(50_000),
    'assets/1': crypto.randomBytes(2_000),
    'assets/2': Buffer.from('Thelorin font bytes')
  };
  const readFile = async (p) => files[p];
  const exportMetadata = {
    fileMetadata: {
      ios: {
        bundle: 'bundle.hbc',
        assets: [
          { path: 'assets/1', ext: 'png' },
          { path: 'assets/2', ext: 'otf' }
        ]
      }
    }
  };
  const storage = fakeStorage({ streams: true });
  const { manifest, uploads } = await buildManifest({
    platform: 'ios',
    exportMetadata,
    readFile,
    runtimeVersion: RUNTIME,
    expoClient: { name: 'MCR Gents', extra: { apiUrl: 'https://www.manchestergents.com', note: 'naïve “quotes” ✓' } },
    assetBaseUrl: 'https://updates.manchestergents.com',
    message: 'Fixes the RSVP sheet'
  });
  const entry = signedEntry({ kind: 'manifest', object: manifest, privateKeyPem, message: 'Fixes the RSVP sheet' });
  await uploadAssets(storage, uploads, readFile);
  await writePointer(storage, pointerKey('production', 'ios', RUNTIME), nextPointer(null, entry));

  // Expo's own signer gives the same signature (PKCS#1 v1.5 is deterministic).
  const expoSig = csc.signBufferRSASHA256AndVerify(
    csc.convertPrivateKeyPEMToPrivateKey(privateKeyPem),
    csc.convertCertificatePEMToCertificate(certificatePem),
    Buffer.from(entry.body, 'utf8')
  );
  assert.equal(entry.signature, `sig="${expoSig}", keyid="main", alg="rsa-v1_5-sha256"`);

  const srv = await startServer({ storage });
  try {
    const res = await fetch(`${srv.base}/manifest`, { headers: updateHeaders({ 'expo-expect-signature': 'sig, keyid="main", alg="rsa-v1_5-sha256"' }) });
    assert.equal(res.status, 200);
    const [part] = parseMultipart(res.headers.get('content-type'), Buffer.from(await res.arrayBuffer()).toString('utf8'));
    assert.ok(clientVerifies(certificatePem, part.body, part.headers['expo-signature']), 'signature verifies with the certificate');
    assert.ok(!clientVerifies(certificatePem, part.body.replace('RSVP', 'RSVQ'), part.headers['expo-signature']), 'a changed manifest does not');
    const { certificatePem: otherCert } = throwawayCertificate();
    assert.ok(!clientVerifies(otherCert, part.body, part.headers['expo-signature']), 'another certificate does not');

    const got = JSON.parse(part.body);
    assert.equal(got.id, manifest.id);
    for (const a of [got.launchAsset, ...got.assets]) {
      const u = new URL(a.url);
      assert.equal(u.origin, 'https://updates.manchestergents.com');
      const r = await fetch(`${srv.base}${u.pathname}`);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('content-type'), a.contentType);
      const bytes = Buffer.from(await r.arrayBuffer());
      assert.equal(crypto.createHash('sha256').update(bytes).digest('base64url'), a.hash, `${a.url} matches its hash`);
    }

    // Roll back to the built-in version: a signed directive part.
    const directive = signedEntry({ kind: 'directive', object: buildRollBackDirective(), privateKeyPem });
    await writePointer(storage, pointerKey('production', 'ios', RUNTIME), nextPointer(nextPointer(null, entry), directive));
  } finally {
    await srv.close();
  }
  // A new server (empty cache) sees the directive.
  const srv2 = await startServer({ storage });
  try {
    const res = await fetch(`${srv2.base}/manifest`, { headers: updateHeaders() });
    const [part] = parseMultipart(res.headers.get('content-type'), await res.text());
    assert.equal(part.headers['content-disposition'], 'form-data; name="directive"');
    assert.equal(JSON.parse(part.body).type, 'rollBackToEmbedded');
    assert.ok(clientVerifies(certificatePem, part.body, part.headers['expo-signature']));
  } finally {
    await srv2.close();
  }
});

test('the committed certificate is a valid code-signing certificate for 10 years', () => {
  const pem = fs.readFileSync(path.join(MOBILE, 'certs/ota-certificate.pem'), 'utf8');
  const cert = new crypto.X509Certificate(pem);
  assert.match(cert.subject, /CN=Manchester Gents/);
  assert.ok(cert.keyUsage?.includes('1.3.6.1.5.5.7.3.3'), 'extended key usage: code signing');
  const years = (Date.parse(cert.validTo) - Date.parse(cert.validFrom)) / (365.25 * 86_400_000);
  assert.ok(years > 9.9 && years < 10.1, `valid for ${years.toFixed(2)} years`);
  assert.equal(cert.publicKey.asymmetricKeyDetails.modulusLength, 2048);
});

// Only on a machine that has the real key (Leo's Mac); never prints it.
const KEY_PATH = process.env.OTA_PRIVATE_KEY_PATH || path.join(os.homedir(), '.config/mg-ota/private-key.pem');
test('the signing key on this machine matches the committed certificate', { skip: !fs.existsSync(KEY_PATH) && 'no signing key on this machine' }, () => {
  const certificatePem = fs.readFileSync(path.join(MOBILE, 'certs/ota-certificate.pem'), 'utf8');
  const privateKeyPem = fs.readFileSync(KEY_PATH, 'utf8');
  assertKeyMatchesCertificate(privateKeyPem, certificatePem);
  if (!skip) {
    const keyPair = csc.convertKeyPairPEMToKeyPair({
      privateKeyPEM: privateKeyPem,
      publicKeyPEM: forge.pki.publicKeyToPem(csc.convertCertificatePEMToCertificate(certificatePem).publicKey)
    });
    csc.validateSelfSignedCertificate(csc.convertCertificatePEMToCertificate(certificatePem), keyPair);
  }
});
