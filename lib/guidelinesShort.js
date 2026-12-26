// The community guidelines' short version, which every member agrees to: as they
// join (components/AuthForm.js), and again whenever the guidelines change enough
// to ask (app/guidelines/short). The app gets it from GET /api/v1/content.
// Agreeing to it is agreeing to the full ones (lib/guidelinesContent.js), a link
// away above "I agree", so the two have to say the same things. When either
// changes, see lib/guidelinesVersion.js.
export const guidelinesShort = {
  intro: 'The important bits. Every gent agrees to these.',
  points: [
    { title: 'Be kind, and take no for an answer', text: 'If it isn’t a clear yes, it’s a no.' },
    { title: 'Keep it clean, and legal', text: 'Nothing sexual, explicit or illegal in chats, photos or profiles.' },
    {
      title: 'No hate, no harassment',
      text: 'That includes racism, homophobia, transphobia and kink shaming. How you treat members outside the club counts too.'
    },
    {
      title: 'Ask before you share a photo',
      text: 'Take it down if you’re asked. If someone shares a private one of you, tell us and we’ll take it down within 48 hours.'
    },
    { title: 'Adults only', text: 'The club is for people aged 18 and over. We report child sexual abuse to the National Crime Agency.' },
    { title: 'Tell us if something’s wrong', text: 'Use Report. We aim to look within 24 hours, and always within 48. We won’t tell them it was you.' },
    {
      title: 'If someone breaks these',
      text: 'We can remove what they posted, stop them using the chats, close their account or turn them away from nights. They can appeal.'
    }
  ],
  note: 'This is the short version. Tapping “I agree” means you agree to the full guidelines too.'
};
