// The offline page (lib/offlinePage.js, served at /offline by
// app/offline/route.js and cached by public/sw.js). It must work from the
// cache with no network: one self-contained document, nothing about who's
// signed in, and nothing it needs from /_next.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OFFLINE_TEXT, offlineHtml } from '../lib/offlinePage.js';

test('the exact words', () => {
  assert.equal(OFFLINE_TEXT, 'You’re offline. Chat will reconnect when you’re back online.');
  assert.ok(offlineHtml().includes(OFFLINE_TEXT));
});

test('a whole document that needs nothing from the network but its cached font', () => {
  const html = offlineHtml();
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<html lang="en-GB">/);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.doesNotMatch(html, /\/_next\//);
  assert.doesNotMatch(html, /<script[^>]+src=/);
  assert.doesNotMatch(html, /<link[^>]+stylesheet/);
  // Only same-site URLs, and only the font public/sw.js caches.
  const urls = [...html.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]).filter((u) => !u.startsWith('#'));
  assert.deepEqual(urls, ['/fonts/Thelorin.otf']);
  // It comes back by itself.
  assert.match(html, /addEventListener\('online'/);
});

test('the same font the service worker caches', async () => {
  const { readFileSync } = await import('node:fs');
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /OFFLINE_ASSETS = \['\/fonts\/Thelorin\.otf'\]/);
  assert.match(sw, /OFFLINE_URL = '\/offline'/);
});
