// What someone agrees to by adding photos to a night's gallery (app/upload-credit.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoUseWords } from '../src/lib/photoUse.js';

const USE = 'for free on our website, app and social media, and to promote our nights, with credit.';

test('your own photos, and just the one', () => {
  assert.equal(photoUseWords(), `They stay yours. By adding them, you let the club keep them and use them ${USE} Only add photos you took, or have permission to share.`);
  assert.equal(photoUseWords({ one: true }), `It stays yours. By adding it, you let the club keep it and use it ${USE} Only add photos you took, or have permission to share.`);
});

test('someone else’s: you say they’re happy with it', () => {
  assert.equal(photoUseWords({ theirs: true }), `They stay theirs. By adding them, you’re telling us they’re happy for the club to keep them and use them ${USE}`);
  assert.equal(photoUseWords({ theirs: true, one: true }), `It stays theirs. By adding it, you’re telling us they’re happy for the club to keep it and use it ${USE}`);
});
