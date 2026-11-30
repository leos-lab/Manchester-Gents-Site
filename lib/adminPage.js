import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from './auth';

// For admin pages outside app/admin (a night's guest list, sharing, door):
// sends anyone else to sign in (or home if signed in but not an admin).
export async function requireAdminPage(returnTo) {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect(`/login?redirect=${encodeURIComponent(returnTo || '/admin')}`);
  if (session.user.role !== 'ADMIN') redirect('/');
  return session;
}
