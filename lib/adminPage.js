import { getSession } from './session';
import { redirect } from 'next/navigation';
import { needsEmailCheck, verifyEmailHref } from './emailCheck';

// Every admin page calls this first, in app/admin and outside it (a night's
// guest list, sharing, door); a layout's check alone can be skipped. Sends
// anyone else to sign in (or home if signed in but not an admin).
export async function requireAdminPage(returnTo) {
  const session = await getSession();
  if (!session?.user) redirect(`/login?redirect=${encodeURIComponent(returnTo || '/admin')}`);
  if (session.user.role !== 'ADMIN') redirect('/');
  // An admin who has just changed their address.
  if (needsEmailCheck(session.user)) redirect(verifyEmailHref(returnTo || '/admin'));
  return session;
}
