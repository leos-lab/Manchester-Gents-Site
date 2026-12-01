import { getSession } from './session';
import { redirect } from 'next/navigation';

// For admin pages outside app/admin (a night's guest list, sharing, door):
// sends anyone else to sign in (or home if signed in but not an admin).
export async function requireAdminPage(returnTo) {
  const session = await getSession();
  if (!session?.user) redirect(`/login?redirect=${encodeURIComponent(returnTo || '/admin')}`);
  if (session.user.role !== 'ADMIN') redirect('/');
  return session;
}
