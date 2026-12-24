import { redirect } from 'next/navigation';
import Story from '@/components/story/Story';
import { NOBODY } from '@/components/story/slides';
import { getSession } from '@/lib/session';

export const metadata = {
  title: 'Adults only | Manchester Gents',
  robots: { index: false }
};

export const dynamic = 'force-dynamic';

// Where someone who's told us they're under 18 lands (lib/adultsOnly.js): as
// they say so, and each time they sign in after that. They're signed out, so
// there's nothing of theirs on it. Anyone who is signed in isn't blocked.
export default async function AdultsOnlyPage() {
  const session = await getSession();
  if (session?.user) redirect('/');
  return <Story step="adults" mine={NOBODY} />;
}
