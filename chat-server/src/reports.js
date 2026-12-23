// The reason that locks a photo: nobody, the club's admins included, can open
// it again. The same words as lib/reportReasons.js on the website.
export const UNDER_18 = 'Someone may be under 18';
export const isUnder18 = (reason) => String(reason || '').startsWith(UNDER_18);
