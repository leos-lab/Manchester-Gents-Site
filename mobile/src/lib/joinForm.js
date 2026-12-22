import { isEmail } from './emailCheck.js';

// The boxes on Join's first two steps (app/register.js): which are showing,
// in the order Return moves through them, and what's wrong with each. Plain
// functions, no React, so Node can test them (test/joinForm.test.mjs).
const HANDLE = /^[a-z0-9_.]{2,30}$/i;

export function joinFields(step, form) {
  if (step === 0) return ['firstName', 'lastName', ...(form.shareFirstName ? [] : ['preferredName']), 'email', 'password'];
  if (step === 1) return [form.hasInstagram ? 'instagramHandle' : 'preferredContactMethod', 'phoneNumber'];
  return [];
}

// The step's errors for these values: { field: message }.
export function joinProblems(step, form) {
  const e = {};
  if (step === 0) {
    if (!form.firstName.trim()) e.firstName = 'Please provide your first name.';
    if (!form.lastName.trim()) e.lastName = 'Please provide your last name.';
    if (!form.shareFirstName && !form.preferredName.trim()) e.preferredName = 'Add the name you’d like members to see.';
    if (!isEmail(form.email)) e.email = 'Enter a valid email address.';
    if (form.password.length < 8) e.password = 'Use at least 8 characters.';
  }
  if (step === 1) {
    if (form.hasInstagram && !HANDLE.test(form.instagramHandle.trim().replace(/^@/, ''))) {
      e.instagramHandle = 'Enter your Instagram username.';
    }
    const contact = form.preferredContactMethod.trim();
    if (!form.hasInstagram && contact && contact.length < 3) e.preferredContactMethod = 'Use at least 3 characters, or leave it empty.';
    if (form.phoneNumber.trim() && form.phoneNumber.replace(/\D/g, '').length < 7) e.phoneNumber = 'At least 7 digits.';
  }
  return e;
}

// The highest box on the page with an error, for Continue to scroll to.
export const firstProblem = (step, form, errors) => joinFields(step, form).find((key) => errors[key]) ?? null;

// Where Return goes from this box; null from the last one.
export function fieldAfter(step, form, key) {
  const fields = joinFields(step, form);
  return fields[fields.indexOf(key) + 1] ?? null;
}
