import { redirect } from 'next/navigation';
import Footer from '@/components/Footer';
import AuthShell from '@/components/AuthShell';
import VerifyEmail from '@/components/VerifyEmail';
import shell from '@/components/AuthShell.module.css';
import { appLink, verifyEmailHref } from '@/lib/emailCheck';
import { isExistingMember, isLinkSent } from '@/lib/emailVerification';
import { getAuthNight } from '@/lib/authNight';
import { getSession } from '@/lib/session';
import { getSiteStage } from '@/lib/siteStage';
import { isComingSoon } from '@/lib/comingSoonConfig';
import { safeNext } from '@/lib/safeNext';
import prisma from '@/lib/prisma';

export const metadata = {
  title: 'Confirm your email | Manchester Gents',
  robots: { index: false }
};

export const dynamic = 'force-dynamic';

// The email check at sign-up: where the "Confirm your email" link goes
// (?token=), and the "Check your email" page a member sees until they've
// opened it (components/EmailCheckGate.js sends them here, with ?next=).
export default async function VerifyEmailPage(props) {
  const searchParams = await props.searchParams;
  const token = typeof searchParams?.token === 'string' ? searchParams.token : '';
  const next = safeNext(searchParams?.next);
  const session = await getSession();
  if (!token && !session?.user?.id) redirect(`/login?redirect=${encodeURIComponent(verifyEmailHref(next))}`);

  // The address comes from the database: the sign-in cookie keeps the one
  // they signed in with, even after it's changed.
  const [night, stage, comingSoon, user] = await Promise.all([
    getAuthNight(),
    getSiteStage(),
    isComingSoon(),
    session?.user?.id ? prisma.user.findUnique({ where: { id: session.user.id }, select: { email: true, emailVerifiedAt: true, welcomeEmailSentAt: true } }) : null
  ]);

  const linkSent = Boolean(user && !user.emailVerifiedAt && (await isLinkSent({ id: session.user.id, email: user.email })));

  return (
    <div className={shell.page}>
      <AuthShell night={night} page="email">
        <VerifyEmail
          key={token}
          token={token}
          next={next}
          appHref={appLink(stage)}
          appOnly={comingSoon && session?.user?.role !== 'ADMIN'}
          member={user ? { email: user.email, verified: Boolean(user.emailVerifiedAt), linkSent, existing: isExistingMember(user) } : null}
        />
      </AuthShell>
      <Footer />
    </div>
  );
}
