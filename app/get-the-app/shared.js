import Link from 'next/link';
import NavBar from '@/components/NavBar';
import Footer from '@/components/Footer';
import { CoverImage, NightSentence } from '@/components/night';
import NumberedSteps from '@/components/ui/NumberedSteps';
import Note from '@/components/ui/Note';
import styles from './page.module.css';
import { ButtonRow } from '@/components/ui/Button';
import PageShell from '@/components/ui/PageShell';

// Pieces shared by /get-the-app and its iPhone and Android pages
// (documentation/mockups/all-pages-members.html, "Get the app").

// The page: the words and steps on the left, the app on a phone on the right.
// sentence  the big line (Thelorin)
// sub       the plain line under it
// actions   the buttons
// night     from phoneNight() (night.js), for the phone
export function AppLayout({ sentence, sub, actions, night, notice = null, children }) {
  return (
    <PageShell>
      <NavBar />
      <main className={styles.app}>
        <div className={styles.copy}>
          {notice}
          <NightSentence size="page" className={styles.say} subClassName={styles.sub} sub={sub}>
            {sentence}
          </NightSentence>
          {actions ? <ButtonRow className={styles.actions}>{actions}</ButtonRow> : null}
          {children}
        </div>
        <PhoneDevice night={night} />
      </main>
      <Footer />
    </PageShell>
  );
}

// The app itself, on a phone, showing the night as the home screen does.
// Decorative: the same words are on the page around it.
export function PhoneDevice({ night }) {
  const tonight = night?.phase === 'tonight';
  return (
    <div className={styles.deviceColumn} aria-hidden="true">
      <div className={styles.device}>
        <div className={styles.screen}>
          <span className={styles.screenPicture}>
            <CoverImage cover={night?.cover ?? null} seed={night?.id ?? 'get-the-app'} crop="tall" />
          </span>
          <div className={styles.screenTop}>
            <span>Manchester Gents</span>
          </div>
          <div className={styles.screenBottom}>
            <p className={styles.screenSay}>{night?.sentence || 'Your next night will be here.'}</p>
            <p className={styles.screenSub}>{night?.sub || 'Then its chat, and the photos the morning after.'}</p>
            <span className={styles.screenButton}>{tonight ? 'Open the chat' : 'See the night'}</span>
          </div>
          <div className={styles.tabs}>
            <span className={styles.tabOn}>Home</span>
            <span>What’s on</span>
            <span>Chats</span>
            <span>Profile</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// How to get it, in order. items: [node, …]
export function AppSteps({ children }) {
  return <NumberedSteps label="How to get the app">{children}</NumberedSteps>;
}

// The note on dev and UAT.
export function TestSiteNote() {
  return (
    <Note tone="gold" className={styles.test}>
      <p>
        <b>This is the test site.</b> The app here is a test version, so it comes through TestFlight on iPhone and Google Play
        testing on Android. Can’t use the app? <Link href="/chat">Chats also work on the website.</Link>
      </p>
    </Note>
  );
}

export function TestingNotice() {
  return (
    <section className={styles.notice}>
      <h2>The app is still in testing</h2>
      <p>Thanks for helping us try it before it reaches the App Store and Google Play. A few things to expect:</p>
      <ul>
        <li>
          <strong>It’s a test copy.</strong> Messages, places at nights and photos in it stay in the test and never reach the real Manchester
          Gents site or other members.
        </li>
        <li>
          <strong>Things may break</strong> or change between versions, and new versions arrive regularly.
        </li>
        <li>
          <strong>The icon has a badge</strong> so you can tell it apart from the real app, which will sit alongside it
          when that launches.
        </li>
        <li>
          <strong>Sign in with your Manchester Gents email and password.</strong> If you joined very recently and it doesn’t work,
          create an account in the app.
        </li>
      </ul>
    </section>
  );
}

export function FeedbackNote() {
  return (
    <section className={styles.notice}>
      <h2>Tell us what you think</h2>
      <p>
        Leave feedback in the <strong>community chat</strong>: open the app, go to Chats, then Community chat. Tell us what you were
        doing, what happened, and which phone you have. A screenshot helps.
      </p>
      <p>
        Can’t open the app? <Link href="/chat?room=community">Post in the community chat on the website.</Link>
      </p>
    </section>
  );
}

export function Requirements({ children }) {
  return (
    <section className={styles.requirements}>
      <h2>Before you start</h2>
      <ul>{children}</ul>
    </section>
  );
}

// The quiet line at the foot of the left column.
export function AppFootnote({ children }) {
  return <p className={styles.note}>{children}</p>;
}
