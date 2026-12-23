import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import PageShell from '@/components/ui/PageShell';
import Button, { ButtonRow } from '@/components/ui/Button';
import { NightSentence } from '@/components/night';
import prisma from '@/lib/prisma';
import { getHomeContent } from '@/lib/homeContent';
import { getSession } from '@/lib/session';
import { isTestSite } from '@/lib/siteStage';
import { isTester } from '@/lib/testers';
import { TESTER_PATH, currentTicks } from '@/lib/testerTasks';
import Install from './Install';
import TesterPage from './TesterPage';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Selected beta testers | Manchester Gents', robots: { index: false } };

const SEEN_EVERY = 10 * 60 * 1000;

function Frame({ children }) {
  return (
    <PageShell>
      <NavBar />
      <main id="main">{children}</main>
      <Footer />
    </PageShell>
  );
}

function Message({ sentence, children, actions }) {
  return (
    <Frame>
      <section className={styles.message}>
        <NightSentence size="page" tone="gold">
          {sentence}
        </NightSentence>
        <p>{children}</p>
        <ButtonRow>{actions}</ButtonRow>
      </section>
    </Frame>
  );
}

// For people chosen to test the app and website before launch (Admin, Beta
// testers), on dev and UAT only: how to install it, what to try, and where to
// say what happened (documentation/mockups/selected-beta-tester.html). The link
// lets nobody in by itself: they sign in, and have to be in the test.
export default async function SelectedBetaTesterPage() {
  if (!(await isTestSite())) notFound();
  const session = await getSession();
  const next = `?redirect=${encodeURIComponent(TESTER_PATH)}`;
  if (!session?.user?.id) {
    return (
      <Message
        sentence="You’ve been selected."
        actions={
          <>
            <Button href={`/login${next}`}>Sign in</Button>
            <Button href={`/register${next}`} variant="line">
              Not a member yet? Join
            </Button>
          </>
        }
      >
        <b>You’re one of the first to try the brand new Manchester Gents app and website.</b> Sign in with your usual email and password to see
        how to install it and what to test.
      </Message>
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      firstName: true,
      preferredName: true,
      role: true,
      betaApprovedAt: true,
      betaTester: { select: { googleEmail: true, googleAddedAt: true, lastSeenAt: true } },
      betaTicks: { select: { task: true } },
      betaFeedback: { select: { task: true } }
    }
  });
  if (!isTester(user)) {
    return (
      <Message sentence="This page is for selected testers." actions={<Button href="/get-the-app#request">Ask to join the test</Button>}>
        You’re not on the list yet, but you can ask to join. We’ll email you once you’re approved.
      </Message>
    );
  }

  // For the admins' list. An organiser having a look isn't a tester.
  const seen = user.betaTester?.lastSeenAt;
  if ((user.betaTester || user.role !== 'ADMIN') && (!seen || Date.now() - seen.getTime() > SEEN_EVERY)) {
    const lastSeenAt = new Date();
    await prisma.betaTester
      .upsert({ where: { userId: user.id }, update: { lastSeenAt }, create: { userId: user.id, lastSeenAt } })
      .catch((error) => console.error('Tester last seen failed', error?.message || error));
  }

  const { iosAppUrl, androidAppUrl, androidGroupUrl } = await getHomeContent();
  const userAgent = (await headers()).get('user-agent') || '';
  return (
    <Frame>
      <TesterPage
        name={user.preferredName?.trim() || user.firstName?.trim() || null}
        ticks={currentTicks(user.betaTicks.map((t) => t.task))}
        told={currentTicks(user.betaFeedback.map((f) => f.task))}
        started={user.betaTicks.length > 0 || user.betaFeedback.length > 0}
        userAgent={userAgent}
        install={
          <Install
            links={{ ios: iosAppUrl, android: androidAppUrl, androidGroup: androidGroupUrl }}
            google={{ email: user.betaTester?.googleEmail || '', added: Boolean(user.betaTester?.googleAddedAt) }}
            android={/Android/.test(userAgent)}
          />
        }
      />
    </Frame>
  );
}
