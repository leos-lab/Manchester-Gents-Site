import Link from 'next/link';

import { getHomeContent } from '@/lib/homeContent';
import { isTestSite } from '@/lib/siteStage';
import { AppFootnote, AppLayout, AppSteps, FeedbackNote, Requirements, TestingNotice, TestSiteNote } from '../shared';
import BetaSection from '../BetaSection';
import { phoneNight } from '../night';
import styles from '../page.module.css';
import Button from '@/components/ui/Button';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Get the app for iPhone | Manchester Gents'
};

const TESTFLIGHT_APP = 'https://apps.apple.com/app/testflight/id899247664';

// iPhone: while testing, people request to join; an admin approves them in
// the app, which emails the TestFlight invite.
export default async function IosPage() {
  const [{ iosAppUrl }, testing, night] = await Promise.all([getHomeContent(), isTestSite(), phoneNight()]);
  const footnote = (
    <AppFootnote>
      On Android? <Link href="/get-the-app/android">Get the app for Android</Link>. Can’t use the app?{' '}
      <Link href="/chat">Chats also work on the website.</Link>
    </AppFootnote>
  );

  if (!iosAppUrl) {
    return (
      <AppLayout night={night} sentence="The app for iPhone is nearly here." sub="The iPhone app isn’t ready to download yet. Check back soon.">
        {footnote}
      </AppLayout>
    );
  }

  if (!testing) {
    return (
      <AppLayout
        night={night}
        sentence="Your nights, chats and photos, on your iPhone."
        sub="Download Manchester Gents from the App Store. On your iPhone it’s called MCR Gents: open it and sign in with your Manchester Gents email and password."
        actions={
          <Button href={iosAppUrl} target="_blank" rel="noreferrer">
            Download on the App Store
          </Button>
        }
      >
        {footnote}
      </AppLayout>
    );
  }

  return (
    <AppLayout
      night={night}
      sentence="Your nights, chats and photos, on your iPhone."
      sub="While the app is in testing, it comes through TestFlight, Apple’s own app for trying apps before they reach the App Store. Ask to join below, and once we’ve approved you it takes about two minutes to install."
      actions={
        <>
          <Button href="#request">Ask to join the test</Button>
          <Button href={TESTFLIGHT_APP} variant="line" target="_blank" rel="noreferrer">
            Get TestFlight now
          </Button>
        </>
      }
    >
      <AppSteps>
        <li>
          <b>Sign in and ask to join the test</b> below. Your details are filled in from your account.
        </li>
        <li>
          <b>We approve your request</b>, usually within a day, and email you a TestFlight invite.
        </li>
        <li>
          <b>Install TestFlight</b> from the App Store (it’s free and made by Apple), then open the invite on your iPhone and tap
          Accept and Install.
        </li>
        <li>
          <b>Open MCR Gents</b> (the app’s name on your home screen), sign in, and allow notifications so you hear about new messages and nights.
        </li>
      </AppSteps>
      <TestSiteNote />
      <Requirements>
        <li>An iPhone on iOS 16.4 or later. You’ll find your version in Settings, under General, then About.</li>
        <li>Your Apple Account, the one you use for the App Store.</li>
        <li>
          <strong>Open the invite email on your iPhone.</strong> The invite only works there, not on a computer.
        </li>
      </Requirements>
      <BetaSection platform="IOS" links={{ iosAppUrl }} />
      <section className={styles.platform}>
        <h2>Good to know</h2>
        <ul className={styles.facts}>
          <li>New versions appear in TestFlight. Turn on Automatic Updates there to get them without thinking.</li>
          <li>Each test version works for 90 days. We’ll have a newer one out well before then.</li>
          <li>To stop testing, delete the app, or open it in TestFlight and tap Stop Testing.</li>
        </ul>
      </section>
      <TestingNotice />
      <FeedbackNote />
      {footnote}
    </AppLayout>
  );
}
