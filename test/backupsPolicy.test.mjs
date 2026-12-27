// What the privacy policy and /delete-account say about backups (npm run
// test:unit). All three places say the same, on the website and in the app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { db, load } from './helpers/site.mjs';
import { privacyPolicyFor } from '../lib/consentContent.js';

const OLDER = 'an older one that may have photos added before 22 December 2026. You can ask us to delete yours from it.';

for (const apps of [false, true]) {
  test(`apps ${apps}: the policy says how long backups are kept, and that an older one stays`, () => {
    const { sections, paragraphs } = privacyPolicyFor({ apps });
    const { body } = sections.find((each) => each.id === 'how-long');
    const row = body.flatMap((block) => block.table?.rows || block.rows || []).find(([what]) => what === 'Backups');
    assert.equal(row[1], 'Up to 60 days, then overwritten. Photos added before 22 December 2026 may also be in an older backup, which we keep. You can ask us to delete yours from it.');
    const stays = body.filter((block) => block.list).at(-1).list;
    assert.equal(stays.at(-1), `backups are overwritten within 60 days, except ${OLDER}`);
    // Older app builds show these.
    assert.match(paragraphs.join('\n'), /except an older one that may have photos added before 22 December 2026/);
  });
}

test('/delete-account says the same', async () => {
  db.event = { findFirst: async () => null, findMany: async () => [] };
  const DeleteAccount = (await load('app/delete-account/page.js')).default;
  const page = renderToStaticMarkup(await DeleteAccount());
  assert.ok(page.slice(page.indexOf('id="kept"')).includes(`Backups are overwritten within 60 days, except ${OLDER}`));
});
