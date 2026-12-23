// The email check at sign-up, for pages and the browser: no database or Node
// imports (the tokens and emails are in lib/emailVerification.js).

// The `code` on the 403 a member gets until they confirm their email. The
// words are for people: app builds from before the check show `error` as it is.
export const EMAIL_UNVERIFIED = 'email_unverified';
export const EMAIL_UNVERIFIED_MESSAGE = 'Confirm your email address first: open the link we emailed you, then try again.';

export const needsEmailCheck = (user) => user?.emailVerified === false;

// "Check your email", and where to go once it's confirmed.
export function verifyEmailHref(next = '/') {
  return next && next !== '/' ? `/verify-email?next=${encodeURIComponent(next)}` : '/verify-email';
}

// Pages an unconfirmed member can still open (components/EmailCheckGate.js):
// the check itself, the public pages about the club's rules and the app, the
// ways in and out, and supporting the club: that page does its own check, as a
// supporter with a new address must still be able to cancel.
const OPEN_PATH =
  /^\/(verify-email|privacy|guidelines|photo-notice|delete-account|get-the-app|coming-soon|login|register|forgot-password|reset-password|support-the-club)(\/|$)/;
export const isOpenBeforeEmailCheck = (pathname) => OPEN_PATH.test(pathname || '');

// Opens the app from a web page: each copy of the site opens its own build
// (the schemes in mobile/app.config.js).
const APP_LINKS = { prod: 'mcrgents://', uat: 'mcrgents.uat://', dev: 'mcrgents.dev://' };
export const appLink = (stage) => APP_LINKS[stage] || APP_LINKS.dev;
