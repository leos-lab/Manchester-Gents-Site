// A header search bar on a screen pushed over the tabs leaves a black "(tabs)"
// bar over them when it closes (src/components/SearchField.js). Inside a tab
// there's a header of its own, so it's fine there, as in Members.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const app = new URL('../app/', import.meta.url);

test('no screen over the tabs has a header search bar', () => {
  const screens = readdirSync(app, { recursive: true }).filter((f) => f.endsWith('.js') && !f.startsWith('(tabs)'));
  assert.ok(screens.includes('chat-search.js'));
  const found = screens.filter((f) => /headerSearchBarOptions\s*:/.test(readFileSync(new URL(f, app), 'utf8')));
  assert.deepEqual(found, []);
});

test('the members wall only opens inside a tab', () => {
  const read = (f) => readFileSync(new URL(f, app), 'utf8');
  assert.ok(!existsSync(new URL('members.js', app)), 'app/members.js would open it over the tabs');
  assert.match(read('(tabs)/members/index.js'), /<MembersWall explore \/>/);
  assert.match(read('(tabs)/profile/members.js'), /export \{ MembersWall as default \}/);
});
