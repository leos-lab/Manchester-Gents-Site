import { notFound, redirect } from 'next/navigation';
import { needsEmailCheck, verifyEmailHref } from '@/lib/emailCheck';
import prisma from '@/lib/prisma';
import { PUBLIC_MEMBER_SELECT, toPublicMember } from '@/lib/publicProfile';
import { getSession } from '@/lib/session';
import { isSupportOpen, publishableKey } from '@/lib/support/config';
import { getSupport, supportBoard } from '@/lib/support/members';
import { forLog, syncMember } from '@/lib/support/rows';
import SupportPage from './SupportPage';

export const dynamic = 'force-dynamic';
// Visitors can read it, but it's only linked from inside the club: the app's
// store listings link to our public pages, which mustn't ask for money.
export const metadata = { title: 'Support the club | Manchester Gents', robots: { index: false } };

const HERE = '/support-the-club';

// Chipping in every month, and looking after it once you do: who may see it and
// what it needs. Signed out, it says what it's for and asks you to sign in. How it looks is SupportPage.js.
//   ?thanks=1  back from paying
//   ?back=1    back from Stripe's own page
export default async function SupportTheClubPage({ searchParams }) {
  if (!isSupportOpen()) notFound();
  const { thanks, back } = await searchParams;
  const session = await getSession();
  if (!session?.user) {
    if (thanks || back) redirect(`/login?redirect=${encodeURIComponent(`${HERE}?${thanks ? 'thanks' : 'back'}=1`)}`);
    // Only the numbers: nothing about any member.
    const { count, summary, costs } = await supportBoard();
    return <SupportPage visitor board={{ count, summary, costs, named: [], quiet: 0 }} />;
  }
  const me = session.user.id;

  // Stripe's message about what they just did may not have come yet, so ask. If
  // it can't be reached, the page shows what we know.
  if (thanks || back) {
    await syncMember(me).catch((error) => console.error(`Support: couldn’t ask Stripe about member ${me} on their way back:`, forLog(error)));
  }
  const support = await getSupport(me);
  // A supporter who has just changed their email must still be able to cancel.
  if (!support && needsEmailCheck(session.user)) redirect(verifyEmailHref(HERE));

  const [board, member] = await Promise.all([supportBoard(), prisma.user.findUnique({ where: { id: me }, select: PUBLIC_MEMBER_SELECT })]);
  const { name, avatarUrl } = toPublicMember(member);
  return <SupportPage board={board} support={support} me={{ name, avatarUrl }} publishableKey={publishableKey()} thanks={Boolean(thanks)} />;
}
