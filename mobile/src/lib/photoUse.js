// What someone lets the club do with the photos they add to a night's gallery:
// said above the button that adds them, every time, so adding them is agreeing
// to it. The website says the same (lib/photoUse.js), and the community
// guidelines say it in full.

// The guidelines' section about it (app/info/[page].js opens there).
export const PHOTOS_YOU_ADD = 'photos-you-add';

//   one     there's only one photo
//   theirs  they're adding them for someone else
export function photoUseWords({ one = false, theirs = false } = {}) {
  const [They, them, stay] = one ? ['It', 'it', 'stays'] : ['They', 'them', 'stay'];
  const use = `keep ${them} and use ${them} for free on our website, app and social media, and to promote our nights, with credit.`;
  if (theirs) return `${They} ${stay} theirs. By adding ${them}, you’re telling us they’re happy for the club to ${use}`;
  return `${They} ${stay} yours. By adding ${them}, you let the club ${use} Only add photos you took, or have permission to share.`;
}
