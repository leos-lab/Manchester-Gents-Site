import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/mcr-gent/index.js';

const to = (url) => {
  const response = worker.fetch(new Request(url));
  assert.equal(response.status, 301);
  return response.headers.get('location');
};

test('mcr.gent links open the same page on the club’s site', () => {
  assert.equal(to('https://mcr.gent/'), 'https://www.manchestergents.com/');
  assert.equal(to('https://www.mcr.gent/events/2026autumn?from=ig'), 'https://www.manchestergents.com/events/2026autumn?from=ig');
  assert.equal(to('http://mcr.gent/login?admin=1'), 'https://www.manchestergents.com/login?admin=1');
});

test('an odd path never sends anyone to another site', () => {
  for (const url of ['https://mcr.gent//evil.com', 'https://mcr.gent/\\evil.com', 'https://mcr.gent/@evil.com']) {
    assert.equal(new URL(to(url)).host, 'www.manchestergents.com', url);
  }
});
