// The community guidelines' short version, which members agree to: from GET
// /api/v1/content ({ intro, points: [{ title, text }], note }). A website from
// before it had one sends the five promises members ticked then. Null if there's
// nothing to agree to.
export function shortGuidelines(content) {
  if (content?.guidelinesShort?.points?.length) return content.guidelinesShort;
  if (!content?.guidelines?.length) return null;
  return {
    intro: 'Every gent agrees to these.',
    points: content.guidelines.map(({ title, description }) => ({ title, text: description })),
    note: 'Tapping “I agree” means you agree to the full guidelines too.'
  };
}
