// Maintenance mode (lib/health.js, middleware.js): what the app sees.
//   - On a normal site, /api/health is 200 { ok: true }.
//   - On a site started with MAINTENANCE_MODE=1 (E2E_MAINTENANCE_URL), /api/health
//     and /api/v1/* answer 503 { maintenance: true }, so the app shows its
//     "Back shortly" screen. Skipped unless E2E_MAINTENANCE_URL is set, e.g.
//       MAINTENANCE_MODE=1 npx next dev -p 3107
//       E2E_MAINTENANCE_URL=http://localhost:3107 npm run test:e2e
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSettings, login } from './lib.mjs';

const s = loadSettings();
const maintenanceUrl = (process.env.E2E_MAINTENANCE_URL || '').replace(/\/$/, '');

test('health: a normal site reports ok', async (t) => {
  const res = await fetch(`${s.baseUrl}/api/health`, { cache: 'no-store' });
  if (res.status === 404) return t.skip('/api/health not deployed on this site yet');
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.equal(body.ok, true);
  assert.equal(body.maintenance, false);
  assert.equal(body.database?.ok, true);
});

test('health: a normal site still signs members in', { skip: !s.ready && `test members not set in ${s.file}` }, async () => {
  const { token } = await login(s.baseUrl, s.a.email, s.a.password);
  assert.ok(token);
});

const skipMaintenance = !maintenanceUrl && 'E2E_MAINTENANCE_URL not set';

test('maintenance switch: /api/health is 503 with maintenance true', { skip: skipMaintenance }, async () => {
  const res = await fetch(`${maintenanceUrl}/api/health`, { cache: 'no-store' });
  const body = await res.json();
  assert.equal(res.status, 503);
  assert.equal(body.maintenance, true);
  assert.equal(body.ok, false);
});

test('maintenance switch: app API answers 503 maintenance, signed in or not', { skip: skipMaintenance }, async () => {
  for (const [method, path, body] of [
    ['GET', '/api/v1/events?scope=upcoming'],
    ['GET', '/api/v1/me'],
    ['POST', '/api/v1/auth/login', { identifier: 'nobody', password: 'x' }]
  ]) {
    const res = await fetch(`${maintenanceUrl}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    });
    assert.equal(res.status, 503, `${method} ${path}`);
    const json = await res.json();
    assert.equal(json.maintenance, true, `${method} ${path}`);
    assert.ok(json.error, `${method} ${path} has a message`);
    assert.equal(res.headers.get('retry-after'), '30', `${method} ${path} Retry-After`);
  }
});

test('maintenance switch: pages show the branded "Back shortly" page (503)', { skip: skipMaintenance }, async () => {
  for (const path of ['/', '/events', '/login']) {
    const res = await fetch(`${maintenanceUrl}${path}`, { redirect: 'manual' });
    assert.equal(res.status, 503, path);
    assert.match(res.headers.get('content-type') || '', /text\/html/, path);
    const html = await res.text();
    assert.match(html, /Back shortly/, path);
    assert.match(html, /\/api\/health/, `${path} page checks /api/health to come back`);
  }
  const icon = await fetch(`${maintenanceUrl}/icons/favicon.ico`);
  assert.equal(icon.status, 200, 'static files still load during maintenance');
});
