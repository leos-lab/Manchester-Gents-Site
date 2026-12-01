'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { photographyNotice, termsChecklist } from '@/lib/consentContent';
import { NightPanel } from '@/components/night';
import ConfirmButtons from '@/components/ui/ConfirmButtons';
import Field from '@/components/ui/Field';
import Note from '@/components/ui/Note';
import StepProgress from '@/components/ui/StepProgress';
import styles from './EventSignupButton.module.css';
import { buttonClass } from '@/components/ui/Button';
import SectionHeading from '@/components/ui/SectionHeading';

const TOTAL_STEPS = 2;
const STEP_TITLES = ['Before you come', 'Anything we should know?'];

// Saying you're coming, on a night's page (the panel at #rsvp under the
// cover). One name all the way through, as in the app: "Count me in" on the
// cover, "Before you come", "Count me in", then "You're going".
//   signed out          sign in (or join) first
//   open                hidden until the cover's "Count me in" (#rsvp) opens
//                       it, so the button isn't on the page twice; then two
//                       steps: the club's promises and the photography
//                       notice, then a note for the team and "Count me in"
//   going               "You're going", the chat, give your place back
//   waiting list        leave the waiting list
//   full / closed       says so
// existingSignup: { status: 'CONFIRMED' | 'WAITLISTED', specialRequests } or null.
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
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [error, setError] = useState(null);
  const [step, setStep] = useState(existingSignup ? TOTAL_STEPS + 1 : 1);
  // The open panel stays folded away until "Count me in" (a link to #rsvp)
  // or a return from signing in (?rsvpStep=) opens it.
  const [expanded, setExpanded] = useState(false);

  const redirectStep = useMemo(() => {
    const rawStep = searchParams?.get('rsvpStep');
    const parsed = rawStep ? Number.parseInt(rawStep, 10) : null;
    if (!Number.isFinite(parsed)) return null;
    return Math.min(TOTAL_STEPS, Math.max(1, parsed));
  }, [searchParams]);

  useEffect(() => {
    const check = () => {
      if (window.location.hash === '#rsvp') setExpanded(true);
    };
    check();
    window.addEventListener('hashchange', check);
    return () => window.removeEventListener('hashchange', check);
  }, []);

  useEffect(() => {
    if (redirectStep) setExpanded(true);
  }, [redirectStep]);

  // Once it opens, bring the panel into view (the cover's link already
  // scrolled there when the panel was empty).
  useEffect(() => {
    if (expanded) document.getElementById('rsvp')?.scrollIntoView({ block: 'start' });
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
    setStep(1);
    setError(null);
    if (window.location.hash === '#rsvp') {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  };

  useEffect(() => {
    setNote(existingSignup?.specialRequests || '');
    setShowCancelConfirm(false);
    setError(null);
    if (existingSignup) {
      setStep(TOTAL_STEPS + 1);
      return;
    }
    setStep(redirectStep || 1);
  }, [existingSignup, redirectStep]);

  const isLoggedIn = Boolean(session);
  const isWaitlisted = existingSignup?.status === 'WAITLISTED';
  const isRegistered = Boolean(existingSignup) && !isWaitlisted;
  const showReservedState = isRegistered || (!existingSignup && step === TOTAL_STEPS + 1);

  const isClosed = useMemo(() => {
    if (closed) return true;
    if (!deadline) return false;
    return new Date(deadline) < new Date();
  }, [closed, deadline]);

  const consentNeedsAttention = useMemo(() => {
    if (!consentSnapshot) return false;
    return termsChecklist.some((term) => consentSnapshot[term.key] !== true);
  }, [consentSnapshot]);

  const consentUpdatedAtText = useMemo(() => {
    if (!consentSnapshot?.consentUpdatedAt) return null;
    try {
      return new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'Europe/London' }).format(
        new Date(consentSnapshot.consentUpdatedAt)
      );
    } catch {
      return null;
    }
  }, [consentSnapshot]);

  // Back to this panel, at the first step, after signing in.
  const redirectTarget = useMemo(() => {
    const query = new URLSearchParams();
    searchParams?.forEach((value, key) => query.append(key, value));
    query.set('rsvpStep', '1');
    return `${pathname || '/'}?${query.toString()}#rsvp`;
  }, [pathname, searchParams]);

  const loginUrl = `/login?redirect=${encodeURIComponent(redirectTarget)}`;
  const registerUrl = `/register?redirect=${encodeURIComponent(redirectTarget)}`;

  const handleNext = () => {
    if (!isLoggedIn) {
      router.push(loginUrl);
      return;
    }
    setStep((prev) => Math.min(TOTAL_STEPS, prev + 1));
  };

  const handleBack = () => setStep((prev) => Math.max(1, prev - 1));

  const handleReserve = async () => {
    if (!isLoggedIn) {
      router.push(loginUrl);
      return;
    }
    if (isClosed || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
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
      setStep(TOTAL_STEPS + 1);
      router.refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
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
      router.refresh();
    } catch (err) {
      setError(err.message);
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
            ? 'You’re in the event chat with everyone else who’s going.'
            : 'We’ll see you there.'}
        </p>
        {request ? <p className={styles.request}>Your note for the team: {request}</p> : null}
        {isRegistered ? (
          showCancelConfirm ? (
            <ConfirmButtons
              className={styles.confirm}
              question="Give your place back? Someone on the waiting list can have it, and you’ll also leave the night’s chat."
              keepLabel="Keep my place"
              confirmLabel="Give it back"
              busyLabel="Giving it back…"
              busy={isCancelling}
              onKeep={() => setShowCancelConfirm(false)}
              onConfirm={handleCancel}
            />
          ) : (
            <div className={styles.actions}>
              {chatHref ? (
                <Link href={chatHref} className={buttonClass({ variant: 'gold', size: 'sm' })}>
                  Open the event chat
                </Link>
              ) : null}
              <button
                type="button"
                className={buttonClass({ variant: 'line', size: 'sm' })}
                onClick={() => setShowCancelConfirm(true)}
              >
                Give your place back
              </button>
            </div>
          )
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

  return (
    <NightPanel as="div" className={styles.panel}>
      <SectionHeading>{STEP_TITLES[step - 1]}</SectionHeading>
      <StepProgress step={step} total={TOTAL_STEPS} className={styles.steps} />

      {step === 1 && (
        <>
          <p className={styles.copy}>
            What every member agrees to, from the <Link href="/guidelines">community guidelines</Link>.
          </p>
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
          {photoNoticeEnabled ? (
            <Note title="Photography notice" className={styles.block}>
              <p>{photographyNotice.paragraphs[2]}</p>
              <p>{photographyNotice.paragraphs[3]}</p>
              <p>
                <Link href="/photo-notice">Read the photography notice</Link>
              </p>
            </Note>
          ) : null}
          {consentUpdatedAtText && !consentNeedsAttention ? <p className={styles.hint}>You agreed on {consentUpdatedAtText}.</p> : null}
          {consentNeedsAttention ? (
            <Note tone="gold" className={styles.block}>
              <p>A few of these still need your agreement. Agree to them on your profile, then come back here.</p>
              <p>
                <Link href="/profile">Review them on your profile</Link>
              </p>
            </Note>
          ) : null}
        </>
      )}

      {step === 2 && (
        <>
          <Field
            as="textarea"
            label="A note for the team (optional)"
            hint="Access needs, or anything else we should prepare. Please don’t include health details."
            rows={3}
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <p className={styles.copy}>
            Once you’re going, you’ll join the night’s chat in the Manchester Gents app and under Chat on the website,
            where you can say hello to everyone else who’s going.
          </p>
          {consentNeedsAttention ? (
            <Note tone="gold" className={styles.block}>
              <p>
                Agree to the community guidelines on <Link href="/profile">your profile</Link> first, then you can
                count yourself in.
              </p>
            </Note>
          ) : null}
        </>
      )}

      <div className={styles.actions}>
        {step < TOTAL_STEPS ? (
          <button type="button" className={buttonClass({ variant: 'gold' })} onClick={handleNext}>
            Continue
          </button>
        ) : (
          <button
            type="button"
            className={buttonClass({ variant: 'gold' })}
            onClick={handleReserve}
            disabled={isSubmitting || consentNeedsAttention}
          >
            {isSubmitting ? 'Counting you in…' : 'Count me in'}
          </button>
        )}
        {step > 1 ? (
          <button type="button" className={buttonClass({ variant: 'line' })} onClick={handleBack}>
            Back
          </button>
        ) : (
          notNow
        )}
      </div>
      {errorLine}
    </NightPanel>
  );
}
