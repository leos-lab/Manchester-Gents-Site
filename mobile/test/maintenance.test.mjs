// Maintenance mode: the API client spots the website's 503 { maintenance: true }
// replies, and checkHealth() reads /api/health. Runs in plain Node: a loader
// hook swaps the Expo config module for a stub and adds the .js extensions
// Metro doesn't need.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const hooks = `
export async function resolve(specifier, context, next) {
  if (specifier === '../config') return { url: 'data:text/javascript,export const API_URL = "https://mg.test";', shortCircuit: true };
  if (specifier === './filePart') return { url: 'data:text/javascript,export const filePart = (a) => a; export const uploadFile = (...a) => globalThis.uploadFile(...a);', shortCircuit: true };
  if (specifier === './appStats') return { url: 'data:text/javascript,export const appStatsHeader = () => null;', shortCircuit: true };
  if (specifier === './maintenance' || specifier === './emailCheck') specifier += '.js';
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`, import.meta.url);

const maintenance = await import('../src/lib/maintenance.js');
const { request, ApiError } = await import('../src/lib/api.js');

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function stubFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push(String(url));
    return handler(String(url), init);
  };
  return calls;
}

test('a 503 maintenance reply turns maintenance on and still rejects the call', async () => {
  maintenance.leaveMaintenance();
  stubFetch(() => json(503, { error: 'Down for maintenance.', maintenance: true }));
  await assert.rejects(request('/api/v1/me'), (err) => err instanceof ApiError && err.status === 503);
  assert.equal(maintenance.isMaintenance(), true);
});

test('checkHealth: 200 means back, 503 means still down, offline means unknown', async () => {
  stubFetch(() => json(200, { ok: true }));
  assert.equal(await maintenance.checkHealth(), true);
  stubFetch(() => json(503, { ok: false, maintenance: true }));
  assert.equal(await maintenance.checkHealth(), false);
  stubFetch(() => {
    throw new TypeError('Network request failed');
  });
  assert.equal(await maintenance.checkHealth(), null);
});

test('checkHealth calls the website health route', async () => {
  const calls = stubFetch(() => json(200, { ok: true }));
  await maintenance.checkHealth();
  assert.deepEqual(calls, ['https://mg.test/api/health']);
});

test('a plain 500 triggers one background health check, which can turn maintenance on', async () => {
  maintenance.leaveMaintenance();
  const calls = stubFetch((url) =>
    url.endsWith('/api/health') ? json(503, { maintenance: true }) : json(500, { error: 'Something went wrong.' })
  );
  await assert.rejects(request('/api/events'), (err) => err.status === 500);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(calls, ['https://mg.test/api/events', 'https://mg.test/api/health']);
  assert.equal(maintenance.isMaintenance(), true);
});

test('a 500 while the site is healthy leaves maintenance off and asks nothing more', async () => {
  maintenance.leaveMaintenance();
  const calls = stubFetch((url) => (url.endsWith('/api/health') ? json(200, { ok: true }) : json(500, {})));
  await assert.rejects(request('/api/events'));
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls.length, 2);
  assert.equal(maintenance.isMaintenance(), false);
});

test('ordinary errors (400, 404) never check health', async () => {
  maintenance.leaveMaintenance();
  const calls = stubFetch(() => json(404, { error: 'Not found.' }));
  await assert.rejects(request('/api/v1/events/nope'), (err) => err.status === 404);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(calls.length, 1);
  assert.equal(maintenance.isMaintenance(), false);
});

test('leaveMaintenance turns it off again', () => {
  maintenance.enterMaintenance('Back soon.');
  assert.equal(maintenance.isMaintenance(), true);
  maintenance.leaveMaintenance();
  assert.equal(maintenance.isMaintenance(), false);
});
