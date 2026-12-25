// Which community guidelines a member has agreed to (app/guidelines/page.js).
// Change this when they change enough to be worth asking about: everyone who
// agreed to earlier ones is then asked once, in the story (storyDue in
// lib/sessionVersion.js) or before they next book (lib/rsvp.js).
export const GUIDELINES_VERSION = '2026-12';
// What's new in this one, in a line. The app has its own copy, for its slide:
// mobile/src/lib/story.js.
export const GUIDELINES_NEWS = 'There’s more on reports, private photos and complaints.';

// After "Not now" they're left alone for the rest of that visit.
const LATER_MS = 12 * 3_600_000;

export const agreedToGuidelines = (user) => Boolean(user?.termsAgreed) && user.guidelinesVersion === GUIDELINES_VERSION;

// Is it time to ask? Not someone who's never agreed to any: nothing has been
// "updated" for them, and booking a night asks.
export const guidelinesDue = (user, now = new Date()) =>
  Boolean(user?.termsAgreed) && !agreedToGuidelines(user) && !(user.guidelinesLaterAt && now - user.guidelinesLaterAt < LATER_MS);

// What agreeing now saves. The first date they ever agreed stays, and so does
// the date they agreed to this version.
export const agreeing = (user, now = new Date()) => ({
  termsConsentCulture: true,
  termsSafeSpace: true,
  termsNoHate: true,
  termsPrivacy: true,
  termsGuidelines: true,
  termsAgreed: true,
  termsSignedAt: user?.termsSignedAt || now,
  guidelinesVersion: GUIDELINES_VERSION,
  guidelinesAgreedAt: (agreedToGuidelines(user) && user.guidelinesAgreedAt) || now,
  guidelinesLaterAt: null,
  consentUpdatedAt: now
});
