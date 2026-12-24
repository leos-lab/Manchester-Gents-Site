// What the forms and routes get from Zod (npm run test:unit): the words people
// see, and the parts of an error the site reads. A new Zod version can change
// both without anything failing to build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { load } from './helpers/site.mjs';

const { eventSchema, passwordResetSchema, profileUpdateSchema, registerSchema } = await load('lib/validators.js');
const { isRawError } = await load('lib/friendlyError.js');

const terms = { termsConsentCulture: true, termsSafeSpace: true, termsNoHate: true, termsPrivacy: true, termsGuidelines: true };
const signUp = {
  email: 'alfie@example.com',
  instagramHandle: 'alfie',
  password: 'a good password',
  firstName: 'Alfie',
  lastName: 'Example',
  shareFirstName: true,
  profilePhotoUrl: 'pinstripe:1',
  profilePhotoOriginalUrl: 'pinstripe:2',
  photoNoticeAgreed: true,
  ageConfirmed: true,
  ...terms
};
const first = (schema, value) => {
  const { error } = schema.safeParse(value);
  assert.equal(error.name, 'ZodError'); // the routes tell it by its name
  return [error.issues[0].path[0], error.issues[0].message];
};

test('sign-up: what’s kept, and our own words for what’s wrong', () => {
  assert.deepEqual(registerSchema.parse({ ...signUp, phoneNumber: '', made: 'up' }), { ...signUp, hasInstagram: true, phoneNumber: null });
  const cases = [
    [{ termsNoHate: false }, 'termsNoHate', 'All terms must be accepted.'],
    [{ ageConfirmed: undefined }, 'ageConfirmed', 'Please confirm you’re 18 or over. Manchester Gents is for adults only.'],
    [{ photoNoticeAgreed: false }, 'photoNoticeAgreed', 'Please accept the photography notice to continue.'],
    [{ instagramHandle: 'a' }, 'instagramHandle', 'Instagram handles need at least 2 characters.'],
    [{ instagramHandle: '' }, 'instagramHandle', 'Instagram username is required unless you opt out.'],
    [{ phoneNumber: '123' }, 'phoneNumber', 'Please provide at least 7 digits.'],
    [{ shareFirstName: false }, 'preferredName', 'Please provide a preferred name if you do not want your first name displayed.'],
    [{ firstName: 'a'.repeat(61) }, 'firstName', 'String must contain at most 60 character(s)']
  ];
  for (const [change, field, message] of cases) assert.deepEqual(first(registerSchema, { ...signUp, ...change }), [field, message]);
});

test('the profile and reset forms show the first problem as it is', () => {
  const profile = { firstName: 'Alfie', lastName: 'Example', shareFirstName: true, ...terms };
  assert.deepEqual(first(profileUpdateSchema, { ...profile, firstName: '' }), ['firstName', 'Please provide your first name.']);
  assert.deepEqual(first(profileUpdateSchema, { ...profile, lastName: 'a'.repeat(61) }), ['lastName', 'String must contain at most 60 character(s)']);
  assert.deepEqual(first(passwordResetSchema, { token: 'a'.repeat(20), password: 'short' }), ['password', 'Use at least 8 characters.']);
});

test('Zod’s own words never count as ours', () => {
  const wrong = [
    [z.string(), undefined],
    [z.string(), null],
    [z.string().min(2), 'a'],
    [z.string().max(2), 'abc'],
    [z.string().email(), 'a'],
    [z.string().url(), 'a'],
    [z.string().regex(/^b$/), 'a'],
    [z.string().datetime(), 'a'],
    [z.number().int(), 1.5],
    [z.number().positive(), -1],
    [z.number().multipleOf(5), 3],
    [z.boolean(), 'yes'],
    [z.enum(['a', 'b']), 'c'],
    [z.literal(true), false],
    [z.array(z.string()).max(1), ['a', 'b']],
    [z.union([z.string(), z.null()]), 5],
    [z.strictObject({}), { a: 1 }],
    [z.record(z.enum(['a']), z.string()), { b: 'c' }],
    [eventSchema, null]
  ];
  for (const [schema, value] of wrong) {
    const { message } = schema.safeParse(value).error.issues[0];
    assert.equal(isRawError(message), true, message);
  }
});

// Zod 4 has no `error.errors`, and takes no notice of the old message options.
test('nothing uses what Zod 4 dropped', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const found = (pattern) => {
    try {
      return execFileSync('grep', ['-rnE', '--include=*.js', pattern, 'app', 'components', 'lib'], { cwd: root, encoding: 'utf8' }).trim();
    } catch (error) {
      if (error.status === 1) return ''; // none
      throw error;
    }
  };
  assert.equal(found(String.raw`\berror\??\.(errors|formErrors)\b|\b(errorMap|required_error|invalid_type_error)\b`), '');
});
