// public/_headers (static files) must carry the same security headers as pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { SECURITY_HEADERS } = createRequire(import.meta.url)('../lib/securityHeaders.cjs');

test('public/_headers matches lib/securityHeaders.cjs', () => {
  const file = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  for (const { key, value } of SECURITY_HEADERS) assert.ok(file.includes(`  ${key}: ${value}\n`), key);
  assert.match(file, /\/_next\/static\/\*\n  Cache-Control: public, max-age=31536000, immutable/);
});
