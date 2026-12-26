// What members let the club do with the photos they add to a night's gallery:
// said beside the button that adds them, on the website and in the app, and in
// full in the community guidelines (npm run test:unit).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { load } from './helpers/site.mjs';
import { guidelinesSections } from '../lib/guidelinesContent.js';
import { PHOTOS_YOU_ADD, photoUseWords } from '../lib/photoUse.js';
import * as app from '../mobile/src/lib/photoUse.js';

const WORDS =
  'They stay yours. By adding them, you let the club keep them and use them for free on our website, app and social media, and to promote our nights, with credit. Only add photos you took, or have permission to share.';

test('the guidelines say it in full, straight after respect for privacy', () => {
  const at = guidelinesSections.findIndex(({ id }) => id === PHOTOS_YOU_ADD);
  assert.equal(guidelinesSections[at - 1].id, 'photos');
  assert.equal(guidelinesSections[at].title, 'Photos you add');
  assert.deepEqual(guidelinesSections[at].body, [
    'Photos you add to a night’s gallery stay yours. By adding them, you let Manchester Gents keep them and use them for free on our website, app and social media, and to promote our nights. We’ll credit you when we use them. Only add photos you took, or have permission to share. They stay in our archive until you ask us to take them down, even if you delete your account.'
  ]);
});

test('the website and the app say the same, and lead to the same section', () => {
  assert.equal(photoUseWords, WORDS);
  assert.equal(app.photoUseWords(), WORDS);
  assert.equal(app.PHOTOS_YOU_ADD, PHOTOS_YOU_ADD);
});

test('the website says it with a link to the section, which leaves what’s typed alone', async () => {
  const { default: PhotoUse } = await load('components/PhotoUse.js');
  const html = renderToStaticMarkup(createElement(PhotoUse));
  assert.ok(html.includes(WORDS));
  assert.match(html, new RegExp(`<a (?=[^>]*href="/guidelines#${PHOTOS_YOU_ADD}")(?=[^>]*target="_blank")[^>]*>How we use your photos</a>`));
});

test('it’s in the panel that asks who’s adding them, before the button that goes on', () => {
  const page = readFileSync(new URL('../app/events/[slug]/photos/EventPhotosClient.js', import.meta.url), 'utf8');
  const panel = page.slice(page.indexOf('id="uploader-title"'));
  const [words, button] = [panel.indexOf('<PhotoUse'), panel.indexOf('Choose photos')];
  assert.ok(words > 0 && words < button);
});
