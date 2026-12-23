// The email check at sign-up: until a member opens the link we email them,
// the app shows "Check your email" (app/check-email.js) and the website's API
// answers 403 { code: 'email_unverified' } for places, chat, members and
// uploads. Plain functions, no React, so Node can test them
// (test/emailCheck.test.mjs).

// Only an explicit `false`: a server or a saved sign-in from before the check
// says nothing about it.
export const needsEmailCheck = (user) => user?.emailVerified === false;

export const isEmailUnverified = (error) => error?.status === 403 && error?.code === 'email_unverified';

// Where the app opens (app/index.js).
export function landingPath({ signedIn, user }) {
  if (!signedIn) return '/welcome';
  return needsEmailCheck(user) ? '/check-email' : '/home';
}

// After the link in the email has been confirmed (app/verify-email.js): 'in'
// when the app can carry on, 'stay' to say it's confirmed and wait (signed
// out, or we couldn't look again just now).
export async function afterConfirming({ signedIn, refreshMe }) {
  if (!signedIn) return 'stay';
  return refreshMe().then(
    () => 'in',
    () => 'stay'
  );
}

// Why it wasn't. A link that has run out or been replaced says so (the server's
// words, with a `code`); anything else is worth another try.
export const confirmProblem = (error) => ({ text: error.message, retry: !['expired', 'invalid'].includes(error.code) });

// The same email check as the server's (zod's, the website's lib/validators.js).
const EMAIL = /^(?!\.)(?!.*\.\.)[a-z0-9_'+\-.]*[a-z0-9_+-]@([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/i;
export const isEmail = (value) => EMAIL.test(String(value || '').trim());

// What's wrong with a change of address, by field ({} when it can be sent).
export function changeEmailProblems({ email, password, current }) {
  const problems = {};
  const next = String(email || '').trim().toLowerCase();
  if (!isEmail(next)) problems.email = 'Enter a valid email address.';
  else if (next === String(current || '').toLowerCase()) problems.email = 'That’s already your email address.';
  if (!password) problems.password = 'Enter your password.';
  return problems;
}
