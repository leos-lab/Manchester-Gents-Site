// Which community guidelines a member has agreed to. Change this when the full
// ones (lib/guidelinesContent.js) or the short version (lib/guidelinesShort.js)
// change enough to be worth asking about: nobody uses the website or the app
// again until they've agreed (storyDue in lib/sessionVersion.js, and
// mobile/src/lib/story.js), nor books a night (lib/rsvp.js).
export const GUIDELINES_VERSION = '2026-12';

export const agreedToGuidelines = (user) => Boolean(user?.termsAgreed) && user.guidelinesVersion === GUIDELINES_VERSION;

// Have they still to agree?
export const guidelinesDue = (user) => Boolean(user) && !agreedToGuidelines(user);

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
  consentUpdatedAt: now
});
