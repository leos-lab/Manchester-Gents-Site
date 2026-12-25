'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { photographyNotice, termsChecklist } from '@/lib/consentContent';
import { GUIDELINES_NEWS } from '@/lib/guidelinesVersion';
import AgreeToGuidelines from '@/components/AgreeToGuidelines';
import { NightPanel } from '@/components/night';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import Field from '@/components/ui/Field';
import Note from '@/components/ui/Note';
import styles from './EventSignupButton.module.css';
import { buttonClass } from '@/components/ui/Button';
import SectionHeading from '@/components/ui/SectionHeading';
import TextLink from '@/components/ui/TextLink';
import { friendlyError } from '@/lib/friendlyError';
import { flushSync } from 'react-dom';

// Saying you're coming, on a night's page (the panel at #rsvp under the
// cover). One name all the way through, as in the app: "Count me in" on the
// cover, "Before you come", "Count me in", then "You're going".
//   signed out          sign in (or join) first
//   open                hidden until the cover's "Count me in" (#rsvp) opens
//                       it, so the button isn't on the page twice; then one
//                       step, as in the app (mobile/app/rsvp.js): the club's
//                       promises and the photography notice (one line when
//                       already agreed), a note for the team, "Count me in"
//   going               "You're going", the chat, give your place back
//   waiting list        leave the waiting list
//   full / closed       says so
// existingSignup: { status: 'CONFIRMED' | 'WAITLISTED', specialRequests } or null.
// consentSnapshot: the five promises (true when agreed), guidelinesAgreed
// (agreed to the community guidelines as they are now), guidelinesAgreedAt and
// photoNoticeAgreed (agreed to the current photography notice).
export default function EventSignupButton({
  eventId,
  deadline,
  existingSignup,
  consentSnapshot,
  photoNoticeEnabled = true,
  closed = false,
  full = false,
  chatHref = null,
  whenLine = ''
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const [note, setNote] = useState(existingSignup?.specialRequests || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  // Give your place back asks in a dialog: nothing on the page moves, and
  // focus comes back to the button if you keep your place.
  const [confirmDialog, confirm] = useConfirm();
  const [error, setError] = useState(null);
  // Booked in this visit (before the page refreshes with the signup).
  const [justBooked, setJustBooked] = useState(false);
  // "Show them": the promises and notice, when they're folded into one line.
  const [showTerms, setShowTerms] = useState(false);
  // The open panel stays folded away until "Count me in" (a link to #rsvp)
  // or a return from signing in (?rsvpStep=) opens it.
  const [expanded, setExpanded] = useState(false);
  // Just gave a place back (or left the waiting list) in this visit: say so.
  const [leftWith, setLeftWith] = useState(null); // 'place' | 'waiting' | null

  // Back from signing in (?rsvpStep=1): open the panel.
  const redirectStep = Boolean(searchParams?.get('rsvpStep'));

  useEffect(() => {
    const check = () => {
      if (window.location.hash === '#rsvp') setExpanded(true);
    };
    // The cover's Count me in: open the panel first, then scroll once. Left
    // to the browser, the link jumps to the still-empty panel and the page
    // scrolls again when it opens, with a frame of bare cover in between.
    const onClick = (e) => {
      const link = e.target?.closest?.('a[href="#rsvp"]');
      if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (window.location.hash !== '#rsvp') window.history.pushState(null, '', '#rsvp');
      flushSync(() => setExpanded(true));
      document.getElementById('rsvp')?.scrollIntoView({ block: 'start' });
    };
    check();
    window.addEventListener('hashchange', check);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('hashchange', check);
      document.removeEventListener('click', onClick);
    };
  }, []);

  useEffect(() => {
    if (redirectStep) setExpanded(true);
  }, [redirectStep]);

  // Once it opens, bring the panel into view (the cover's link already
  // scrolled there when the panel was empty) and move focus to its heading,
  // so a keyboard carries on from Before you come.
  useEffect(() => {
    if (!expanded) return;
    setLeftWith(null);
    document.getElementById('rsvp')?.scrollIntoView({ block: 'start' });
    focusPanelHeading();
  }, [expanded]);

  // While the panel is open, the cover hides its own "Count me in"
  // (app/events/[slug]/page.module.css .countMeIn).
  const panelOpen = expanded;
  useEffect(() => {
    const root = document.documentElement;
    if (panelOpen) root.dataset.rsvpOpen = 'true';
    else delete root.dataset.rsvpOpen;
    return () => {
      delete root.dataset.rsvpOpen;
    };
  }, [panelOpen]);

  const fold = () => {
    setExpanded(false);
    setShowTerms(false);
    setError(null);
    if (window.location.hash === '#rsvp') {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
    // Back to the cover's Count me in, once it shows again.
    requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector('a[href="#rsvp"]')?.focus()));
  };

  useEffect(() => {
    setNote(existingSignup?.specialRequests || '');
    setError(null);
    if (!existingSignup) setJustBooked(false);
  }, [existingSignup]);

  const giveBackRef = useRef(null);
  const isLoggedIn = Boolean(session);
  const isWaitlisted = existingSignup?.status === 'WAITLISTED';
  const isRegistered = Boolean(existingSignup) && !isWaitlisted;
  const showReservedState = isRegistered || (!existingSignup && justBooked);

  // Going now (or not any more): the heading that changed takes focus. Not
  // on the first render, only when it changes in this visit.
  const wasGoing = useRef(showReservedState);
  useEffect(() => {
    if (wasGoing.current === showReservedState) return;
    wasGoing.current = showReservedState;
    // Bring the confirmation (or what replaced it) to the top of the screen.
    document.getElementById('rsvp')?.scrollIntoView({ block: 'start' });
    focusPanelHeading();
  }, [showReservedState]);

  // Gave a place back: once the line saying so shows, it takes focus.
  useEffect(() => {
    if (leftWith && !showReservedState && !expanded) focusPanelHeading();
  }, [leftWith, showReservedState, expanded]);

  const isClosed = useMemo(() => {
    if (closed) return true;
    if (!deadline) return false;
    return new Date(deadline) < new Date();
  }, [closed, deadline]);

  const consentNeedsAttention = useMemo(() => {
    if (!consentSnapshot) return false;
    return termsChecklist.some((term) => consentSnapshot[term.key] !== true);
  }, [consentSnapshot]);

  // The guidelines have changed since they agreed to them. A place they already
  // have never gets this far.
  const guidelinesChanged = Boolean(consentSnapshot) && !consentNeedsAttention && !consentSnapshot.guidelinesAgreed;
  const wasAsked = useRef(guidelinesChanged);
  useEffect(() => {
    // The button they pressed has gone.
    if (wasAsked.current && !guidelinesChanged) focusPanelHeading();
    wasAsked.current = guidelinesChanged;
  }, [guidelinesChanged]);

  // The photography notice still to agree to (this version of it): shown in
  // full, and agreed to by saying you're coming, as in the app.
  const noticeNeeded = photoNoticeEnabled && consentSnapshot?.photoNoticeAgreed !== true;

  const agreedOn = useMemo(() => {
    if (!consentSnapshot?.guidelinesAgreedAt) return null;
    try {
      return new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'Europe/London' }).format(
        new Date(consentSnapshot.guidelinesAgreedAt)
      );
    } catch {
      return null;
    }
  }, [consentSnapshot]);

  // Back to this panel after signing in.
  const redirectTarget = useMemo(() => {
    const query = new URLSearchParams();
    searchParams?.forEach((value, key) => query.append(key, value));
    query.set('rsvpStep', '1');
    return `${pathname || '/'}?${query.toString()}#rsvp`;
  }, [pathname, searchParams]);

  const loginUrl = `/login?redirect=${encodeURIComponent(redirectTarget)}`;
  const registerUrl = `/register?redirect=${encodeURIComponent(redirectTarget)}`;

  const handleReserve = async () => {
    if (!isLoggedIn) {
      router.push(loginUrl);
      return;
    }
    if (isClosed || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      if (noticeNeeded) {
        const agreed = await fetch('/api/photo-notice/acknowledge', { method: 'POST' });
        if (!agreed.ok) throw new Error('We couldn’t save your place just now. Try again in a minute.');
      }
      const payload = note.trim().length ? { specialRequests: note.trim() } : {};
      const response = await fetch(`/api/events/${eventId}/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || 'We couldn’t add you to the guest list just now. Try again in a minute.');
      }
      setJustBooked(true);
      router.refresh();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  // While the question is up, the button that asked it steps aside (it would
  // otherwise sit under the dialog's own Keep my place / Give it back).
  const [asking, setAsking] = useState(false);
  const askToGiveBack = async () => {
    if (isCancelling) return;
    setAsking(true);
    const ok = await confirm({
      title: 'Give your place back?',
      body: 'Someone on the waiting list can have it, and you’ll also leave the night’s chat.',
      cancel: 'Keep my place',
      action: 'Give it back'
    });
    setAsking(false);
    if (ok) handleCancel();
    else requestAnimationFrame(() => giveBackRef.current?.focus());
  };

  // Gives a place back, or leaves the waiting list (the same request).
  const handleCancel = async () => {
    if (!isLoggedIn) {
      router.push(loginUrl);
      return;
    }
    if (isCancelling) return;
    setIsCancelling(true);
    setError(null);
    try {
      const response = await fetch(`/api/events/${eventId}/signup`, { method: 'DELETE' });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || 'We couldn’t give your place back just now. Try again in a minute.');
      }
      setLeftWith(isWaitlisted ? 'waiting' : 'place');
      setExpanded(false);
      if (window.location.hash === '#rsvp') {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      }
      setJustBooked(false);
      router.refresh();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setIsCancelling(false);
    }
  };

  if (status === 'loading') return null;

  const errorLine = error ? (
    <p className={styles.error} role="alert">
      {error}
    </p>
  ) : null;

  // Going.
  if (showReservedState) {
    const request = existingSignup?.specialRequests || note.trim() || null;
    return (
      <NightPanel as="div" className={styles.panel}>
        <h2 className={styles.title}>You’re going.</h2>
        <p className={styles.copy}>
          {whenLine ? `${whenLine}. ` : ''}
          {chatHref
            ? 'You’re in the night’s chat with everyone else who’s going.'
            : 'We’ll see you there.'}
        </p>
        {request ? <p className={styles.request}>Your note for the team: {request}</p> : null}
        {confirmDialog}
        {isRegistered ? (
          // The cover above already offers "Open the night’s chat".
          // Not disabled while it works: a disabled button drops focus.
          <div className={styles.actions}>
            <button
              type="button"
              ref={giveBackRef}
              className={buttonClass({ variant: 'line', size: 'sm' })}
              aria-disabled={isCancelling || undefined}
              style={asking ? { visibility: 'hidden' } : undefined}
              onClick={askToGiveBack}
            >
              {isCancelling ? 'Giving it back…' : 'Give your place back'}
            </button>
          </div>
        ) : (
          <p className={styles.hint} aria-live="polite">
            Adding you to the guest list…
          </p>
        )}
        {errorLine}
      </NightPanel>
    );
  }

  // On the waiting list.
  if (isWaitlisted) {
    return (
      <NightPanel as="div" className={styles.panel}>
        <h2 className={styles.title}>You’re on the waiting list</h2>
        <p className={styles.copy}>
          If a place comes up, the team will move you onto the guest list and let you know.
        </p>
        <div className={styles.actions}>
          <button
            type="button"
            className={buttonClass({ variant: 'line', size: 'sm' })}
            disabled={isCancelling}
            onClick={handleCancel}
          >
            {isCancelling ? 'Leaving…' : 'Leave the waiting list'}
          </button>
        </div>
        {errorLine}
      </NightPanel>
    );
  }

  if (isClosed) {
    return closed ? null : (
      <NightPanel as="div" className={styles.panel}>
        <SectionHeading>The guest list has closed</SectionHeading>
        <p className={styles.copy}>The guest list for this night has closed. See you at the next one.</p>
      </NightPanel>
    );
  }

  if (full) {
    return (
      <NightPanel as="div" className={styles.panel}>
        <SectionHeading>This night is full</SectionHeading>
        <p className={styles.copy}>
          Every place is taken. Places sometimes come back when someone can’t make it, so check again nearer the night.
        </p>
      </NightPanel>
    );
  }

  // Just gave a place back: a line to say it's done.
  if (leftWith && !expanded) {
    return (
      <NightPanel as="div" className={styles.panel}>
        <h2 className={styles.title}>{leftWith === 'waiting' ? 'You’ve left the waiting list.' : 'You’ve given your place back.'}</h2>
        <p className={styles.copy} role="status">
          {leftWith === 'waiting'
            ? 'Changed your mind? Count me in is still at the top of the page.'
            : 'Thanks for letting us know. Changed your mind? Count me in is at the top of the page while places last.'}
        </p>
      </NightPanel>
    );
  }

  // Folded away until "Count me in" on the cover opens it.
  if (!expanded) return null;

  const notNow = (
    <button type="button" className={buttonClass({ variant: 'line' })} onClick={fold}>
      Not now
    </button>
  );

  // Signed out: sign in (or join) first.
  if (!isLoggedIn) {
    return (
      <NightPanel as="div" className={styles.panel}>
        <SectionHeading>Before you come</SectionHeading>
        <p className={styles.copy}>Sign in to say you’re coming. New to the club? Join first, and you’ll come straight back here.</p>
        <div className={styles.actions}>
          <Link href={loginUrl} className={buttonClass({ variant: 'gold' })}>
            Sign in
          </Link>
          <Link href={registerUrl} className={buttonClass({ variant: 'line' })}>
            Join the club
          </Link>
        </div>
      </NightPanel>
    );
  }

  const termsList = (
    <ul className={styles.terms}>
      {termsChecklist.map((term) => {
        const accepted = consentSnapshot?.[term.key] === true;
        return (
          <li key={term.key} className={accepted ? styles.agreed : styles.missing}>
            <span className={styles.tick} aria-hidden="true">
              {accepted ? (
                <svg viewBox="0 0 16 16" width="14" height="14" focusable="false">
                  <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : null}
            </span>
            <span>
              <b>{term.title}</b>
              {accepted ? <span className={styles.srOnly}> (agreed)</span> : <span className={styles.termState}>Not agreed yet</span>}
              <span className={styles.termText}>{term.description}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );

  const noticeBlock = (
    <Note title="Photography notice" className={styles.block}>
      <p>{photographyNotice.paragraphs[2]}</p>
      <p>{photographyNotice.paragraphs[3]}</p>
      <p>
        <Link href="/photo-notice">Read the photography notice</Link>
      </p>
    </Note>
  );

  // Everything already agreed: one line, with the full text a tap away.
  const allAgreed = !consentNeedsAttention && !guidelinesChanged && !noticeNeeded;

  return (
    <NightPanel as="div" className={styles.panel}>
      <SectionHeading>Before you come</SectionHeading>

      {allAgreed ? (
        <>
          <p className={styles.copy}>
            {photoNoticeEnabled
              ? 'You’ve agreed to the community guidelines and the photography notice.'
              : 'You’ve agreed to the community guidelines.'}{' '}
            <TextLink tone="inline" aria-expanded={showTerms} onClick={() => setShowTerms((shown) => !shown)}>
              {showTerms ? 'Hide them' : 'Show them'}
            </TextLink>
          </p>
          {showTerms ? (
            <>
              {termsList}
              {photoNoticeEnabled ? noticeBlock : null}
              {agreedOn ? <p className={styles.hint}>You agreed on {agreedOn}.</p> : null}
              <p className={styles.hint}>
                <Link href="/guidelines">Read the full community guidelines</Link>
              </p>
            </>
          ) : null}
        </>
      ) : (
        <>
          {consentNeedsAttention ? (
            <>
              <p className={styles.copy}>
                What every member agrees to, from the <Link href="/guidelines">community guidelines</Link>.
              </p>
              {termsList}
              <Note tone="gold" className={styles.block}>
                <p>A few of these still need your agreement. Agree to them on your profile, then come back here.</p>
                <p>
                  <Link href="/profile">Review them on your profile</Link>
                </p>
              </Note>
            </>
          ) : guidelinesChanged ? (
            <Note tone="gold" title="We’ve updated our community guidelines" className={styles.block}>
              <p>
                {GUIDELINES_NEWS} Please agree to them before you say you’re coming.{' '}
                <a href="/guidelines" target="_blank">
                  Read the full guidelines
                </a>
              </p>
              <AgreeToGuidelines />
            </Note>
          ) : (
            <p className={styles.copy}>
              You’ve agreed to the community guidelines.{' '}
              <TextLink tone="inline" href="/guidelines">
                Read them again
              </TextLink>
            </p>
          )}
          {noticeNeeded ? (
            <>
              <p className={styles.copy}>Saying you’re coming means you agree to the photography notice.</p>
              {noticeBlock}
            </>
          ) : null}
        </>
      )}

      <Field
        as="textarea"
        label="A note for the team (optional)"
        hint="Anything we should know? For example, you need step-free access, or it’s your first night. Please don’t share medical details."
        rows={3}
        maxLength={500}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <p className={styles.copy}>
        Once you’re going, you’ll join the night’s chat in the Manchester Gents app and under Chat on the website, where
        you can say hello to everyone else who’s going.
      </p>

      <div className={styles.actions}>
        <button
          type="button"
          className={`${buttonClass({ variant: 'gold' })} ${styles.submit}`}
          onClick={handleReserve}
          disabled={isSubmitting || consentNeedsAttention || guidelinesChanged}
        >
          {isSubmitting ? (
            <>
              <span className={styles.busyLong}>Counting you in…</span>
              <span className={styles.busyShort}>Adding you…</span>
            </>
          ) : (
            'Count me in'
          )}
        </button>
        {notNow}
      </div>
      {errorLine}
    </NightPanel>
  );
}

// The panel's heading, focused without scrolling (a heading takes focus only
// when asked to, so it gets tabindex -1).
function focusPanelHeading() {
  requestAnimationFrame(() => {
    const heading = document.querySelector('#rsvp h2');
    if (!heading) return;
    heading.setAttribute('tabindex', '-1');
    heading.style.outline = 'none';
    heading.focus({ preventScroll: true });
  });
}
