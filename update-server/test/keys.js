// Throwaway signing keys and self-signed certificates for the tests (openssl).
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function throwawayCertificate(commonName = 'Test') {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ota-test-'));
  try {
    fs.writeFileSync(path.join(dir, 'key.pem'), privateKeyPem, { mode: 0o600 });
    execFileSync(
      'openssl',
      ['req', '-x509', '-new', '-key', path.join(dir, 'key.pem'), '-subj', `/CN=${commonName}`, '-days', '2', '-sha256', '-out', path.join(dir, 'cert.pem')],
      {
        stdio: 'ignore'
      }
    );
    return { privateKeyPem, certificatePem: fs.readFileSync(path.join(dir, 'cert.pem'), 'utf8') };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
