import Link from 'next/link';
import { ANDROID_JOIN_URL } from '@/lib/testerTasks';
import { getHomeContent } from '@/lib/homeContent';
import { isTestSite } from '@/lib/siteStage';
import { AppFootnote, AppLayout, AppSteps, FeedbackNote, Requirements, TestingNotice, TestSiteNote } from '../shared';
import BetaSection from '../BetaSection';
import { phoneNight } from '../night';
import styles from '../page.module.css';
import Button from '@/components/ui/Button';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Get the app for Android | Manchester Gents'
};

// Android: while testing, people request to join; an admin approves them in
// the app, which emails the testers group and Google Play testing links.
export default async function AndroidPage() {
  const [{ androidAppUrl, androidGroupUrl }, testing, night] = await Promise.all([getHomeContent(), isTestSite(), phoneNight()]);
  const footnote = (
    <AppFootnote>
      On an iPhone? <Link href="/get-the-app/ios">Get the app for iPhone</Link>. Can’t use the app?{' '}
      <Link href="/chat">Chats also work on the website.</Link>
    </AppFootnote>
  );

  if (!androidAppUrl) {
    return (
      <AppLayout night={night} sentence="The app for Android is nearly here." sub="The Android app isn’t ready to download yet. Check back soon.">
        {footnote}
      </AppLayout>
    );
  }

  if (!testing) {
    return (
      <AppLayout
        night={night}
        sentence="Your nights, chats and photos, on your Android phone."
        sub="Download Manchester Gents from Google Play. On your phone it’s called MCR Gents: open it and sign in with your Manchester Gents email and password."
        actions={
          <Button href={androidAppUrl} target="_blank" rel="noreferrer">
            Get it on Google Play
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
      sentence="Your nights, chats and photos, on your Android phone."
      sub="While the app is in testing, Google only lets signed-up testers install it. Ask to join below, and once we’ve approved you, you install it from Google Play as usual."
      actions={<Button href="#request">Ask to join the test</Button>}
    >
      <AppSteps>
        <li>
          <b>Sign in and ask to join the test</b> below, giving the email address of your Google account.
        </li>
        <li>
          <b>We approve your request</b>, usually within a day, and email you the links.
        </li>
        <li>
          {androidGroupUrl ? (
            <>
              <b>Join the testers group</b>, then <b>install MCR Gents UAT</b>
            </>
          ) : (
            <b>Install MCR Gents UAT</b>
          )}{' '}
          from Google Play, with the links in the email.
        </li>
        <li>
          <b>Open MCR Gents</b> (the app’s name on your home screen), sign in, and allow notifications so you hear about new messages and nights.
        </li>
      </AppSteps>
      <TestSiteNote />
      <Requirements>
        <li>An Android phone on Android 7 or later.</li>
        <li>
          <strong>The same Google account</strong> for every step as the one signed in to the Play Store on your phone. Testing
          access is tied to that account.
        </li>
      </Requirements>
      <BetaSection platform="ANDROID" links={{ androidAppUrl, androidGroupUrl }} />
      <section className={styles.platform}>
        <h2>Good to know</h2>
        <ul className={styles.facts}>
          <li>
            If Google Play says the app isn’t available, wait a few minutes after we’ve approved you and try again, and check
            you’re using the same Google account.
          </li>
          <li>New versions arrive through Google Play like any other app update.</li>
          <li>
            To stop testing, leave the test on{' '}
            <a href={ANDROID_JOIN_URL} target="_blank" rel="noopener noreferrer">
              Google’s test page
            </a>
            , then delete the app.
          </li>
        </ul>
      </section>
      <TestingNotice />
      <FeedbackNote />
      {footnote}
    </AppLayout>
  );
}
