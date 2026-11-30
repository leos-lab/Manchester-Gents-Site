import Link from 'next/link';
import { NightButton } from '@/components/night';
import { getHomeContent } from '@/lib/homeContent';
import { isTestSite } from '@/lib/siteStage';
import BetaSection from './BetaSection';
import { phoneNight } from './night';
import { AppFootnote, AppLayout, AppSteps, FeedbackNote, TestingNotice, TestSiteNote } from './shared';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Get the app | Manchester Gents'
};

// Pick your phone. The home page's buttons go straight to /get-the-app/ios
// and /get-the-app/android. On dev and UAT, members request to join the beta
// here too (and land here if they aren't in it yet). On the live site the
// buttons go straight to the stores once an admin has set the links.
export default async function GetTheAppPage(props) {
  const searchParams = await props.searchParams;
  const testing = await isTestSite();
  const [links, night] = await Promise.all([getHomeContent(), phoneNight()]);
  // Sent here by middleware: signed in, but not a beta tester yet.
  const betaRequired = testing && searchParams?.beta === 'required';
  const iosHref = !testing && links.iosAppUrl ? links.iosAppUrl : '/get-the-app/ios';
  const androidHref = !testing && links.androidAppUrl ? links.androidAppUrl : '/get-the-app/android';
  const external = (href) => (href.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {});

  return (
    <AppLayout
      night={night}
      notice={
        betaRequired ? (
          <p className={styles.formDone} role="status">
            This test version of the site is for beta testers. Request to join below, and you’ll be able to use it once you’re
            approved. Until then you can still see the home page.
          </p>
        ) : null
      }
      sentence="Your nights, chats and photos, on your phone."
      sub="Every night’s chat lives in the app now, along with your place on the list and the photos the morning after. It’s called MCR Gents."
      actions={
        <>
          <NightButton href={iosHref} {...external(iosHref)}>
            Get it for iPhone
          </NightButton>
          <NightButton href={androidHref} variant="line" {...external(androidHref)}>
            Get it for Android
          </NightButton>
        </>
      }
    >
      {testing ? (
        <>
          <p className={styles.small}>For an iPhone on iOS 16.4 or later, or an Android phone on Android 7 or later.</p>
          <AppSteps>
            <li>
              <b>Ask to join the test</b> below. Your details come from your account, so it’s one tap.
            </li>
            <li>
              <b>We approve you</b>, usually within a day, and email you an invite.
            </li>
            <li>
              <b>Install it from the invite</b>: through TestFlight on iPhone, or Google Play testing on Android.
            </li>
            <li>
              <b>Open MCR Gents</b>, sign in, and allow notifications so you hear about new messages and nights.
            </li>
          </AppSteps>
          <TestSiteNote />
          <BetaSection links={links} />
          <TestingNotice />
          <FeedbackNote />
        </>
      ) : (
        <AppFootnote>
          Can’t use the app? <Link href="/chat">Chats also work on the website.</Link>
        </AppFootnote>
      )}
    </AppLayout>
  );
}
