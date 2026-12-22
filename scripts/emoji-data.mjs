// Writes the website emoji picker's data (components/chat/EmojiPicker.js) to
// public/emoji/data.json, so browsers load it from our own site and never
// from a CDN. Run after upgrading emoji-picker-element-data:
//
//   npm run emoji:data
//
// Only emojis up to Emoji 11.0 are kept, with their skin tones. That's the
// newest version in the app's picker (rn-emoji-keyboard 1.7.0), so the app
// and the website offer the same set. Raise MAX_VERSION when the app's
// picker moves on.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_VERSION = 11;

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const source = require.resolve('emoji-picker-element-data/en/emojibase/data.json');
const out = path.join(root, 'public', 'emoji', 'data.json');

const all = JSON.parse(readFileSync(source, 'utf8'));
const kept = all
  .filter((e) => e.version <= MAX_VERSION)
  .map((e) => {
    if (!e.skins) return e;
    const skins = e.skins.filter((s) => s.version <= MAX_VERSION);
    const { skins: _skins, ...rest } = e;
    return skins.length ? { ...rest, skins } : rest;
  });

mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(kept));
console.log(`public/emoji/data.json: ${kept.length} of ${all.length} emojis (up to Emoji ${MAX_VERSION}.0)`);
