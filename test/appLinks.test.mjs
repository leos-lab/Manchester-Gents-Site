// The files that let the links in our emails open the app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { load } from './helpers/site.mjs';

const apple = await load('app/.well-known/apple-app-site-association/route.js');
const android = await load('app/.well-known/assetlinks.json/route.js');
const ask = async (route, host) => {
  const res = await route.GET(new Request(`https://${host}/`, { headers: { host } }));
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /^application\/json/);
  return res.json();
};

const HOSTS = {
  'www.manchestergents.com': ['com.manchestergents.app', undefined],
  'manchestergents.com': ['com.manchestergents.app', undefined],
  'uat.manchestergents.com': ['com.manchestergents.app.uat', 'uat'],
  'dev.manchestergents.com': ['com.manchestergents.app.dev', 'development']
};

test('iPhone: each copy of the site names its own app, and only our emails’ links', async () => {
  for (const [host, [id]] of Object.entries(HOSTS)) {
    const { applinks } = await ask(apple, host);
    assert.equal(applinks.details.length, 1);
    assert.deepEqual(applinks.details[0].appIDs, [`MS98FXR8TX.${id}`]);
    assert.deepEqual(
      applinks.details[0].components.map((c) => [c['/'], c['?']]),
      [
        ['/verify-email', { token: '?*' }],
        ['/go/*', undefined]
      ]
    );
  }
});

test('Android: the shared debug key is only ever trusted on dev', async () => {
  const [dev] = await ask(android, 'dev.manchestergents.com');
  assert.equal(dev.target.package_name, 'com.manchestergents.app.dev');
  const [debugKey] = dev.target.sha256_cert_fingerprints;
  assert.match(debugKey, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  for (const host of Object.keys(HOSTS).filter((h) => !h.startsWith('dev.'))) {
    assert.ok(!JSON.stringify(await ask(android, host)).includes(debugKey), host);
  }
});

test('Android: the live and UAT apps open links signed by any of Google’s keys for them, never each other’s', async () => {
  const all = [];
  for (const [host, id] of [['www.manchestergents.com', 'com.manchestergents.app'], ['uat.manchestergents.com', 'com.manchestergents.app.uat']]) {
    const [{ target }] = await ask(android, host);
    assert.equal(target.package_name, id);
    assert.equal(target.sha256_cert_fingerprints.length, 3);
    all.push(...target.sha256_cert_fingerprints);
  }
  assert.equal(new Set(all).size, 6);
  for (const key of all) assert.match(key, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});

test('the app claims the address its own copy of the site answers for', () => {
  const require = createRequire(new URL('../mobile/package.json', import.meta.url));
  const file = require.resolve('./app.config.js');
  const before = process.env.APP_VARIANT;
  try {
    for (const [host, [id, variant]] of Object.entries(HOSTS)) {
      if (variant) process.env.APP_VARIANT = variant;
      else delete process.env.APP_VARIANT;
      delete require.cache[file];
      const config = require(file)({ config: {} });
      assert.equal(config.ios.bundleIdentifier, id);
      assert.ok(config.ios.associatedDomains.includes(`applinks:${host}`), host);
      const [filter] = config.android.intentFilters;
      assert.equal(filter.autoVerify, true);
      assert.ok(filter.data.some((d) => d.scheme === 'https' && d.host === host && d.path === '/verify-email'), host);
      assert.ok(filter.data.some((d) => d.scheme === 'https' && d.host === host && d.pathPrefix === '/go/'), host);
      assert.equal(filter.data.length, 2 * config.ios.associatedDomains.length);
    }
  } finally {
    if (before === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = before;
  }
});
