// Why the sign-in page was opened, from where it sends you afterwards
// (?redirect=). nightTitle: the night's name when the path is a night's page.
// Null when there's nowhere in particular to go (the plain sign-in page).
export function nightSlugFrom(path) {
  const m = /^\/events\/([^/?#]+)/.exec(String(path || ''));
  return m ? decodeURIComponent(m[1]) : null;
}

export function signInReason(path, nightTitle = null) {
  const p = String(path || '').split(/[?#]/)[0];
  if (!p || p === '/') return null;
  if (/^\/events\/[^/]+\/photos/.test(p)) return nightTitle ? `Sign in to see the photos from ${nightTitle}.` : 'Sign in to see the photos.';
  if (/^\/events\/[^/]+/.test(p)) return nightTitle ? `Sign in to see ${nightTitle}.` : 'Sign in to see the night.';
  if (p.startsWith('/members')) return 'Sign in to see the members.';
  if (p.startsWith('/chat')) return 'Sign in to see your chats.';
  if (p.startsWith('/notifications')) return 'Sign in to see your notifications.';
  if (p.startsWith('/profile')) return 'Sign in to see your profile.';
  if (p.startsWith('/verify-email')) return 'Sign in to confirm your email address.';
  if (p.startsWith('/admin')) return 'Sign in to run the club.';
  return 'Sign in to carry on.';
}
