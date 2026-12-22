// Join's boxes: the order Return takes, and the error Continue scrolls to
// (src/lib/joinForm.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fieldAfter, firstProblem, joinFields, joinProblems } from '../src/lib/joinForm.js';

const EMPTY = {
  firstName: '',
  lastName: '',
  preferredName: '',
  shareFirstName: true,
  email: '',
  password: '',
  hasInstagram: true,
  instagramHandle: '',
  preferredContactMethod: '',
  phoneNumber: ''
};
const first = (step, form) => firstProblem(step, form, joinProblems(step, form));

test('Return goes down the page, and stops at the last box', () => {
  const walk = (step, form) => {
    const seen = [joinFields(step, form)[0]];
    while (fieldAfter(step, form, seen.at(-1))) seen.push(fieldAfter(step, form, seen.at(-1)));
    return seen;
  };
  assert.deepEqual(walk(0, EMPTY), ['firstName', 'lastName', 'email', 'password']);
  assert.deepEqual(walk(0, { ...EMPTY, shareFirstName: false }), ['firstName', 'lastName', 'preferredName', 'email', 'password']);
  assert.deepEqual(walk(1, EMPTY), ['instagramHandle', 'phoneNumber']);
  assert.deepEqual(walk(1, { ...EMPTY, hasInstagram: false }), ['preferredContactMethod', 'phoneNumber']);
});

test('Continue finds the highest box with an error', () => {
  assert.equal(first(0, EMPTY), 'firstName');
  const named = { ...EMPTY, firstName: 'Al', lastName: 'Fie' };
  assert.equal(first(0, named), 'email');
  assert.equal(first(0, { ...named, shareFirstName: false }), 'preferredName');
  assert.equal(first(0, { ...named, email: 'al@mg.test', password: 'short' }), 'password');
  assert.equal(first(0, { ...named, email: 'al@mg.test', password: 'longenough' }), null);
  assert.equal(first(1, EMPTY), 'instagramHandle');
  assert.equal(first(1, { ...EMPTY, instagramHandle: '@al.fie', phoneNumber: '12' }), 'phoneNumber');
  // Optional without Instagram, and nothing hidden is ever in the way.
  assert.equal(first(1, { ...EMPTY, hasInstagram: false }), null);
  assert.equal(first(2, EMPTY), null);
});
