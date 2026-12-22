// A header search bar on a screen pushed over the tabs leaves a black "(tabs)"
// bar over them when it closes (src/components/SearchField.js). Inside a tab
// there's a header of its own, so it's fine there: the members wall has one
// in a tab, and the field over the tabs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const app = new URL('../app/', import.meta.url);

test('no screen over the tabs has a header search bar', () => {
  const screens = readdirSync(app, { recursive: true }).filter((f) => f.endsWith('.js') && !f.startsWith('(tabs)'));
  assert.ok(screens.includes('chat-search.js') && screens.includes('members.js'));
  const found = screens.filter((f) => /headerSearchBarOptions\s*:(?! overTabs \? undefined :)/.test(readFileSync(new URL(f, app), 'utf8')));
  assert.deepEqual(found, []);
});

test('the members wall knows where it is', () => {
  const read = (f) => readFileSync(new URL(f, app), 'utf8');
  assert.match(read('members.js'), /export default function MembersOverTabs\(\) \{[\s\S]*?<MembersWall overTabs \/>/);
  for (const tab of ['home', 'profile']) assert.match(read(`(tabs)/${tab}/members.js`), /export \{ MembersWall as default \}/);
});
