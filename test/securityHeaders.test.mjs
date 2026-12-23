// The security headers (lib/securityHeaders.cjs): the CSP each stage gets, the
// rollback switch, and the two places that must stay in step with them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { securityHeaders as forMiddleware, withSecurityHeaders } from '../lib/securityHeaders.js';

const require = createRequire(import.meta.url);
const { BASE_HEADERS, STATIC_FILE_HEADERS, buildCsp, securityHeaders } = require('../lib/securityHeaders.cjs');

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
// wrangler.jsonc has whole-line // comments only.
const wrangler = JSON.parse(read('wrangler.jsonc').replace(/^\s*\/\/.*$/gm, ''));

const directives = (csp) =>
  Object.fromEntries(
    csp.split('; ').map((d) => {
      const [name, ...sources] = d.split(' ');
      return [name, sources];
    })
  );
const valueOf = (list, key) => list.find((h) => h.key === key)?.value;

const PINSTRIPE = 'https://api.pinstripehq.com';
const CDN = 'https://cdn.pinstripehq.com';
const config = { chatServerUrl: 'wss://chat-dev.manchestergents.com/ws', pinstripeApiUrl: PINSTRIPE, pinstripeCdnUrl: CDN };

test('each stage may connect to its own chat server, Pinstripe and its photo CDN, and no other', () => {
  const stages = {
    dev: [wrangler.vars, 'wss://chat-dev.manchestergents.com'],
    uat: [wrangler.env.uat.vars, 'wss://chat-uat.manchestergents.com'],
    prod: [wrangler.env.prod.vars, 'wss://chat.manchestergents.com']
  };
  for (const [stage, [vars, chat]] of Object.entries(stages)) {
    const env = read(`cloudflare/${stage}.build.env`);
    const pinstripeApiUrl = env.match(/^NEXT_PUBLIC_PINSTRIPE_API_URL=(.*)$/m)[1];
    const pinstripeCdnUrl = env.match(/^NEXT_PUBLIC_PINSTRIPE_CDN_URL=(.*)$/m)[1];
    const csp = directives(buildCsp({ chatServerUrl: vars.CHAT_SERVER_URL, pinstripeApiUrl, pinstripeCdnUrl }));
    assert.deepEqual(csp['connect-src'], ["'self'", chat, PINSTRIPE], stage);
    assert.deepEqual(csp['img-src'], ["'self'", 'data:', 'blob:', PINSTRIPE, CDN], stage);
  }
});

test('the rest of the policy', () => {
  const csp = directives(buildCsp(config));
  assert.deepEqual(csp['default-src'], ["'self'"]);
  assert.deepEqual(csp['script-src'], ["'self'", "'unsafe-inline'"]);
  assert.deepEqual(csp['style-src'], ["'self'", "'unsafe-inline'"]);
  assert.deepEqual(csp['font-src'], ["'self'", 'data:']);
  for (const name of ['worker-src', 'manifest-src', 'base-uri', 'form-action']) assert.deepEqual(csp[name], ["'self'"], name);
  for (const name of ['frame-ancestors', 'object-src']) assert.deepEqual(csp[name], ["'none'"], name);
});

test('only the origin of a configured URL is allowed', () => {
  const csp = directives(
    buildCsp({ chatServerUrl: ' ws://localhost:8090/ws?x=1 ', pinstripeApiUrl: 'https://user:pw@files.example:8443/api/ ' })
  );
  assert.deepEqual(csp['connect-src'], ["'self'", 'ws://localhost:8090', 'https://files.example:8443']);
});

test('a missing or bad URL adds nothing', () => {
  const bad = [undefined, '', 'not a url', 'chat.manchestergents.com', 'ftp://example.com', 'javascript:alert(1)', '*'];
  for (const url of bad) {
    const text = buildCsp({ chatServerUrl: url, pinstripeApiUrl: url, pinstripeCdnUrl: url });
    const csp = directives(text);
    assert.deepEqual(csp['connect-src'], ["'self'"], String(url));
    assert.deepEqual(csp['img-src'], ["'self'", 'data:', 'blob:'], String(url));
    assert.doesNotMatch(text, /undefined|null/, String(url));
  }
  // A web address isn't a chat server, and a socket isn't Pinstripe.
  const swapped = buildCsp({ chatServerUrl: 'https://chat.example/ws', pinstripeApiUrl: 'wss://api.example' });
  assert.deepEqual(directives(swapped)['connect-src'], ["'self'"]);
});

test('Stripe’s form is let through only when support is on; everything else is unchanged', () => {
  assert.doesNotMatch(buildCsp(config), /stripe\.com|frame-src/);
  for (const off of [undefined, '']) assert.equal(buildCsp({ ...config, stripePublishableKey: off }), buildCsp(config));

  const without = directives(buildCsp(config));
  const { 'frame-src': frames, ...on } = directives(buildCsp({ ...config, stripePublishableKey: 'pk_test_x' }));
  const script = ['https://js.stripe.com', 'https://*.js.stripe.com'];
  assert.deepEqual(frames, ["'self'", ...script, 'https://hooks.stripe.com', 'https://checkout.stripe.com']);
  assert.deepEqual(on, {
    ...without,
    'script-src': [...without['script-src'], ...script],
    'connect-src': [...without['connect-src'], 'https://api.stripe.com', 'https://checkout.stripe.com'],
    'img-src': [...without['img-src'], 'https://*.stripe.com']
  });
});

test('eval is allowed in next dev only', () => {
  assert.ok(!buildCsp(config).includes('unsafe-eval'));
  assert.ok(directives(buildCsp({ ...config, dev: true }))['script-src'].includes("'unsafe-eval'"));
});

test('enforced unless the report-only switch is on', () => {
  const enforced = securityHeaders(config);
  assert.equal(valueOf(enforced, 'Content-Security-Policy'), buildCsp(config));
  assert.equal(valueOf(enforced, 'Content-Security-Policy-Report-Only'), undefined);

  const reporting = securityHeaders({ ...config, reportOnly: true });
  assert.equal(valueOf(reporting, 'Content-Security-Policy'), undefined);
  assert.equal(valueOf(reporting, 'Content-Security-Policy-Report-Only'), buildCsp(config));

  for (const list of [enforced, reporting]) assert.deepEqual(list.slice(0, BASE_HEADERS.length), BASE_HEADERS);
  // Website chat's "Share location" needs the site's own geolocation.
  assert.equal(valueOf(BASE_HEADERS, 'Permissions-Policy'), 'camera=(), microphone=(), geolocation=(self), payment=(self "https://js.stripe.com" "https://checkout.stripe.com")');
});

test('middleware adds them without replacing a header the route set', () => {
  const response = new Response('', { headers: { 'Referrer-Policy': 'no-referrer' } });
  withSecurityHeaders(response, forMiddleware(config));
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(response.headers.get('content-security-policy'), buildCsp(config));
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
});

// On OpenNext a next.config header wins over the middleware's, so a CSP there
// would replace the stage's one.
test('next.config.js sends the headers without a CSP', async () => {
  const rules = await require('../next.config.js').headers();
  assert.deepEqual(rules.find((r) => r.source === '/:path*').headers, BASE_HEADERS);
  for (const { headers } of rules) {
    for (const { key } of headers) assert.doesNotMatch(key, /content-security-policy/i);
  }
});

test('public/_headers (static files) matches lib/securityHeaders.cjs', () => {
  const file = read('public/_headers');
  const [, everyFile] = file.match(/^\/\*\n((?:  .*\n)+)/m);
  assert.equal(everyFile, STATIC_FILE_HEADERS.map(({ key, value }) => `  ${key}: ${value}\n`).join(''));
  assert.match(file, /\/_next\/static\/\*\n  Cache-Control: public, max-age=31536000, immutable/);
});
