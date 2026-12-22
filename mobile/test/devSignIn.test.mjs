// The simulator sign-in link (app/dev-sign-in.js) must only ever accept a
// token in development builds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { devSignInDecision } from '../src/lib/devSignIn.js';

const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhIn0.c2lnbmF0dXJlLXNpZ25hdHVyZQ';

test('UAT and store builds go home and never take the token', () => {
  for (const isDevBuild of [false, undefined, null, 'true', 1]) {
    const decision = devSignInDecision({ isDevBuild, token: TOKEN });
    assert.deepEqual(decision, { action: 'home' }, `isDevBuild=${String(isDevBuild)}`);
    assert.equal('token' in decision, false);
  }
});

test('development builds check a well-formed token', () => {
  assert.deepEqual(devSignInDecision({ isDevBuild: true, token: TOKEN }), { action: 'validate', token: TOKEN });
  assert.deepEqual(devSignInDecision({ isDevBuild: true, token: ` ${TOKEN}\n` }), { action: 'validate', token: TOKEN });
  assert.deepEqual(devSignInDecision({ isDevBuild: true, token: [TOKEN, 'other'] }), { action: 'validate', token: TOKEN });
});

test('development builds still go home without a usable token', () => {
  for (const token of [undefined, null, '', 'short', 'has a space in it but is long enough', 42, {}, 'x'.repeat(5000)]) {
    assert.deepEqual(devSignInDecision({ isDevBuild: true, token }), { action: 'home' }, `token=${String(token).slice(0, 20)}`);
  }
});

test('only APP_VARIANT=development makes a development build', () => {
  // src/config.js: IS_DEV_BUILD comes from the variant app.config.js puts in `extra`.
  const config = readFileSync(new URL('../src/config.js', import.meta.url), 'utf8');
  assert.match(config, /export const IS_DEV_BUILD = extra\.variant === 'development';/);
  const require = createRequire(import.meta.url);
  const path = require.resolve('../app.config.js');
  const build = (variant) => {
    const before = process.env.APP_VARIANT;
    if (variant === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = variant;
    try {
      delete require.cache[path]; // app.config.js reads APP_VARIANT as it loads
      return require(path)({ config: {} });
    } finally {
      if (before === undefined) delete process.env.APP_VARIANT;
      else process.env.APP_VARIANT = before;
    }
  };
  assert.equal(build('development').extra.variant, 'development');
  assert.deepEqual(build('development').scheme, ['mcrgents', 'mcrgents.dev']);
  assert.equal(build('uat').extra.variant, 'uat');
  assert.deepEqual(build('uat').scheme, ['mcrgents', 'mcrgents.uat']);
  assert.equal(build(undefined).extra.variant, 'production');
  assert.equal(build(undefined).scheme, 'mcrgents');
});
