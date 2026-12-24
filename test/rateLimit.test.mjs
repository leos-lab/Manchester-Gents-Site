// Who shares a rate limit with whom (lib/rateLimit.js).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { load, reset, workerEnv } from './helpers/site.mjs';

// Limits only count on Workers.
Object.defineProperty(globalThis.navigator, 'userAgent', { value: 'Cloudflare-Workers' });
const { isRateLimited, networkOf } = await load('lib/rateLimit.js');

const from = (ip) => new Request('https://www.manchestergents.com/', { headers: ip ? { 'cf-connecting-ip': ip } : {} });
let keys;
beforeEach(() => {
  reset();
  keys = [];
  workerEnv.RL_TEST = { limit: async ({ key }) => ({ success: keys.push(key) > 0 }) };
});

test('an IPv6 address is known by its /64, however it is written; an IPv4 one by itself', () => {
  const same = ['2001:db8:1:2::1', '2001:db8:1:2:ffff:ffff:ffff:ffff', '2001:0DB8:0001:0002:0:0:0:9', '2001:db8:1:2:3::', '2001:db8:1:2::1%eth0'];
  for (const ip of same) assert.equal(networkOf(ip), '2001:db8:1:2::/64', ip);
  assert.equal(networkOf('2001:db8:1:3::1'), '2001:db8:1:3::/64');
  assert.equal(networkOf('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(networkOf('::1'), '0:0:0:0::/64');
  assert.equal(networkOf('203.0.113.7'), '203.0.113.7');
  assert.equal(networkOf('::ffff:203.0.113.7'), '203.0.113.7');
  assert.equal(networkOf('unknown'), 'unknown');
});

test('a limit on one account counts a whole IPv6 network as one sender', async () => {
  for (const ip of ['2001:db8:1:2::1', '2001:db8:1:2::2']) await isRateLimited(from(ip), 'RL_TEST', 'someone');
  assert.deepEqual(keys, Array(2).fill('RL_TEST:2001:db8:1:2::/64:someone'));
});

test('a limit on the address alone still gives each IPv6 address its own, unless it asks', async () => {
  for (const ip of ['2001:db8:1:2::1', '2001:db8:1:2::2']) await isRateLimited(from(ip), 'RL_TEST');
  await isRateLimited(from('2001:db8:1:2::3'), 'RL_TEST', '', { perNetwork: true });
  assert.deepEqual(keys, ['RL_TEST:2001:db8:1:2::1:', 'RL_TEST:2001:db8:1:2::2:', 'RL_TEST:2001:db8:1:2::/64:']);
});

test('IPv4, no address, and limits on any network are as they were', async () => {
  await isRateLimited(from('203.0.113.7'), 'RL_TEST');
  await isRateLimited(from('203.0.113.7'), 'RL_TEST', 'someone');
  await isRateLimited(from(null), 'RL_TEST');
  await isRateLimited(from('2001:db8::1'), 'RL_TEST', 'someone', { perIp: false });
  await isRateLimited(from('2001:db8::1'), 'RL_TEST', '', { perIp: false });
  assert.deepEqual(keys, ['RL_TEST:203.0.113.7:', 'RL_TEST:203.0.113.7:someone', 'RL_TEST:unknown:', 'RL_TEST:only:someone', 'RL_TEST:only:']);
});

test('a check that fails lets the request through, and logs nothing of the caller', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  workerEnv.RL_TEST = {
    limit: async ({ key }) => {
      throw new TypeError(`no answer for ${key}`);
    }
  };
  assert.equal(await isRateLimited(from('203.0.113.7'), 'RL_TEST'), false);
  assert.deepEqual(log.mock.calls.map((call) => call.arguments), [['Rate limit check failed', 'TypeError']]);
});
