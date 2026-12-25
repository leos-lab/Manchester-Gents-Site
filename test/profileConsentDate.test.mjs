// Unit tests for the date a member agreed to the community guidelines
// (npm run test:unit): the profile form sends the promises with every save, so
// changing a phone number mustn't move the date, and the first one is kept
// whatever happens. Through the real route.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { cookie, db, load } from './helpers/site.mjs';

const { PATCH } = await load('app/api/profile/route.js');

const AGREED = {
  termsConsentCulture: true,
  termsSafeSpace: true,
  termsNoHate: true,
  termsPrivacy: true,
  termsGuidelines: true
};
const FORM = { firstName: 'Cal', lastName: 'Test', shareFirstName: true, phoneNumber: '07700 900123', ...AGREED };
const LONG_AGO = new Date('2025-03-01T10:00:00Z');

let member;
let saved;
beforeEach(() => {
  cookie.session = { user: { id: 'cal', instagramHandle: 'cal' } };
  saved = null;
  db.user.findUnique = async () => member;
  db.user.update = async ({ data }) => {
    saved = data;
    return data;
  };
});
const save = () => PATCH(new Request('https://www.manchestergents.com/api/profile', { method: 'PATCH', body: JSON.stringify(FORM) }));

test('changing a detail keeps the date they agreed', async () => {
  member = { ...AGREED, termsAgreed: true, termsSignedAt: LONG_AGO, consentUpdatedAt: LONG_AGO };
  assert.equal((await save()).status, 200);
  assert.equal(saved.phoneNumber, '07700 900123');
  assert.equal('termsSignedAt' in saved, false);
  assert.equal('consentUpdatedAt' in saved, false);
});

for (const [name, was] of Object.entries({
  'a promise they hadn’t made': { ...AGREED, termsGuidelines: false, termsAgreed: true, termsSignedAt: LONG_AGO },
  'no date yet': { ...AGREED, termsAgreed: true, termsSignedAt: null }
})) {
  test(`${name}: noted now, and any first date is kept`, async () => {
    member = was;
    const before = Date.now();
    assert.equal((await save()).status, 200);
    assert.equal(saved.termsAgreed, true);
    assert.equal(saved.termsGuidelines, true);
    if (was.termsSignedAt) assert.equal(saved.termsSignedAt.getTime(), LONG_AGO.getTime());
    else assert.ok(saved.termsSignedAt.getTime() >= before);
    assert.ok(saved.consentUpdatedAt.getTime() >= before);
  });
}
