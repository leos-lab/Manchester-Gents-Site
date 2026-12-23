import { getSession } from '@/lib/session';
import Button, { ButtonRow } from '@/components/ui/Button';
import prisma from '@/lib/prisma';
import BetaRequestForm from './BetaRequestForm';
import { TESTER_PATH } from '@/lib/testerTasks';
import styles from './page.module.css';

const TESTFLIGHT_APP = 'https://apps.apple.com/app/testflight/id899247664';
const PHONE = { IOS: 'iPhone', ANDROID: 'Android' };

// The beta part of the Get the app pages (dev and UAT): sign in, then request
// to join with the account's details filled in; once approved, the install
// links. platform: 'IOS', 'ANDROID', or empty to let them choose.
export default async function BetaSection({ platform = '', links }) {
  const session = await getSession();
  const here = `/get-the-app${platform ? `/${platform === 'IOS' ? 'ios' : 'android'}` : ''}`;

  if (!session?.user?.id) {
    return (
      <section className={styles.notice} id="request">
        <h2>Ask to join the test</h2>
        <p>Sign in with your Manchester Gents account first. We’ll fill in your details so you can send your request.</p>
        <ButtonRow>
          <Button href={`/login?callbackUrl=${encodeURIComponent(`${here}#request`)}`}>
            Sign in to request
          </Button>
          <Button href="/register" variant="line">
            Not a member yet? Join
          </Button>
        </ButtonRow>
      </section>
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      email: true,
      instagramHandle: true,
      role: true,
      betaApprovedAt: true,
      betaRequests: { where: { status: { in: ['PENDING', 'APPROVED'] } }, select: { platform: true, status: true, email: true } }
    }
  });
  const approvedFor = new Set(user.betaRequests.filter((r) => r.status === 'APPROVED').map((r) => r.platform));
  const pending = user.betaRequests.find((r) => r.status === 'PENDING' && (!platform || r.platform === platform));
  const inBeta = user.role === 'ADMIN' || Boolean(user.betaApprovedAt);

  if (inBeta && (!platform || approvedFor.has(platform) || user.role === 'ADMIN')) {
    return (
      <section className={styles.notice} id="request">
        <h2>You’re in the test</h2>
        <p>
          {platform
            ? `Here are your install links. We’ve also emailed them to you.`
            : 'You can use the signed-in site, and your tester page has how to install the app and what to test.'}
        </p>
        {platform ? null : (
          <ButtonRow>
            <Button href={TESTER_PATH}>Open your tester page</Button>
          </ButtonRow>
        )}
        {platform === 'IOS' && links.iosAppUrl ? (
          <ButtonRow>
            <Button href={TESTFLIGHT_APP} variant="line">
              Get TestFlight
            </Button>
            <Button href={links.iosAppUrl}>
              Open the TestFlight invite
            </Button>
          </ButtonRow>
        ) : null}
        {platform === 'ANDROID' && links.androidAppUrl ? (
          <ButtonRow>
            {links.androidGroupUrl ? (
              <Button href={links.androidGroupUrl} variant="line">
                1. Join the testers group
              </Button>
            ) : null}
            <Button href={links.androidAppUrl}>
              {links.androidGroupUrl ? '2. Get it on Google Play' : 'Get it on Google Play'}
            </Button>
          </ButtonRow>
        ) : null}
      </section>
    );
  }

  return (
    <section className={styles.platform} id="request">
      <h2>Ask to join the test</h2>
      {pending ? (
        <p className={styles.formDone}>
          Your {PHONE[pending.platform]} request is waiting for approval. We’ll email {pending.email} once you’re in. You can
          update it below.
        </p>
      ) : (
        <p>We’ve filled in your details from your account. Change them if you’d like the invite somewhere else.</p>
      )}
      <BetaRequestForm platform={platform} email={user.email} instagramHandle={user.instagramHandle} />
    </section>
  );
}
