// Every emoji is in its list from the start (src/lib/emojiPages.js), asked of
// rn-emoji-keyboard's own code, so an upgrade that counts differently fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { nothingFound, WHOLE_CATEGORY } from '../src/lib/emojiPages.js';

const require = createRequire(import.meta.url);
let window = { width: 0, height: 0 };
const load = Module._load;
Module._load = function (name, ...rest) {
  // Only the window is asked for; the rest is styles made as the files load.
  if (name === 'react-native') return { useWindowDimensions: () => window, StyleSheet: { create: (s) => s } };
  return load.call(this, name, ...rest);
};
const React = require('react');
const { renderToString } = require('react-dom/server');
const { KeyboardContext } = require('rn-emoji-keyboard/lib/commonjs/contexts/KeyboardContext');
const { KeyboardProvider } = require('rn-emoji-keyboard/lib/commonjs/contexts/KeyboardProvider');
const categories = require('rn-emoji-keyboard/lib/commonjs/assets/emojis.json');
Module._load = load;

const firstPart = (width, height, props) => {
  window = { width, height };
  let seen;
  const Look = () => {
    seen = React.useContext(KeyboardContext);
    return null;
  };
  renderToString(React.createElement(KeyboardProvider, { onEmojiSelected() {}, open: true, ...props }, React.createElement(Look)));
  return seen.minimalEmojisAmountToDisplay;
};

test("the library's own first part is what stopped the smileys at 53", () => {
  assert.equal(categories[0].data.slice(0, firstPart(411, 2424 / 2.625, {})).length, 53);
});

test('every category, and any search, is whole on every window', () => {
  const all = categories.flatMap((c) => c.data).length;
  assert.ok(categories.length === 9 && all > 1500);
  const windows = {
    'small phone': [320, 533],
    'largest display size': [240, 480],
    'tall Android': [411, 1000],
    'on its side': [923, 411],
    'split screen': [411, 280],
    'Duo open, on its side, half': [420, 700],
    'unfolded Android': [840, 900]
  };
  for (const [name, [width, height]] of Object.entries(windows)) {
    assert.ok(firstPart(width, height, { defaultHeight: WHOLE_CATEGORY }) >= all, name);
  }
});

test('"No emojis found" is only on the search page', () => {
  const pages = (found) => [{ title: 'smileys_emotion', data: [1] }, { title: 'search', data: found }];
  assert.equal(nothingFound({ phrase: 'qqzz', pages: pages([]), open: 1 }), true);
  // Another category opened, the words still in the field.
  assert.equal(nothingFound({ phrase: 'qqzz', pages: pages([]), open: 0 }), false);
  assert.equal(nothingFound({ phrase: 'sun', pages: pages([1]), open: 1 }), false);
  assert.equal(nothingFound({ phrase: 'q', pages: pages([]), open: 1 }), false);
  assert.equal(nothingFound({ phrase: 'qqzz', pages: [], open: 3 }), false);
});
