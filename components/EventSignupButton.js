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

const TOTAL_STEPS = 3;
const STEP_TITLES = ['Before you book', 'Anything we should know?', 'Book your place'];

// Booking a place on a night's page (the panel at #rsvp under the cover):
//   signed out          sign in (or join) to book
//   open                three steps: the club's promises and the photography
//                       notice, special requests, then "Count me in"
//   on the guest list   "You're on the guest list", the chat, give your place back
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

  const redirectStep = useMemo(() => {
    const rawStep = searchParams?.get('rsvpStep');
    const parsed = rawStep ? Number.parseInt(rawStep, 10) : null;
    if (!Number.isFinite(parsed)) return null;
    return Math.min(TOTAL_STEPS, Math.max(1, parsed));
  }, [searchParams]);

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
      return new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short' }).format(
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
        throw new Error(data?.error || 'We couldn’t book your place just now. Try again in a minute.');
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

  // On the guest list.
  if (showReservedState) {
    const request = existingSignup?.specialRequests || note.trim() || null;
    return (
      <NightPanel as="div" className={styles.panel}>
        <h2 className={styles.title}>You’re on the guest list</h2>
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
              question="Give your place back? Someone on the waiting list can have it."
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
            Confirming your place…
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
        <SectionHeading>Booking has closed</SectionHeading>
        <p className={styles.copy}>Bookings for this night are closed. See you at the next one.</p>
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

  // Signed out: sign in (or join) first.
  if (!isLoggedIn) {
    return (
      <NightPanel as="div" className={styles.panel}>
        <SectionHeading>Count me in</SectionHeading>
        <p className={styles.copy}>Sign in to book your place. New to the club? Join first, then book.</p>
        <div className={styles.actions}>
          <Link href={loginUrl} className={buttonClass({ variant: 'gold' })}>
            Sign in to book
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
      <SectionHeading>Count me in</SectionHeading>
      <StepProgress step={step} total={TOTAL_STEPS} title={STEP_TITLES[step - 1]} />

      {step === 1 && (
        <>
          <p className={styles.copy}>
            A reminder of the promises every member makes. You can change them on your profile.
          </p>
          <ul className={styles.terms}>
            {termsChecklist.map((term) => {
              const accepted = consentSnapshot?.[term.key] === true;
              return (
                <li key={term.key} className={accepted ? styles.agreed : styles.missing}>
                  <span className={styles.tick} aria-hidden="true" />
                  <span>
                    <b>{term.title}</b>
                    <span className={styles.termState}>{accepted ? 'Agreed' : 'Not agreed yet'}</span>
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
          {consentUpdatedAtText ? <p className={styles.hint}>Last updated {consentUpdatedAtText}.</p> : null}
          {consentNeedsAttention ? (
            <Note tone="gold" className={styles.block}>
              <p>A few of these still need your agreement. Agree to them on your profile, then come back to book.</p>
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
            label="Special requests (optional)"
            hint="Dietary needs, access, or anything else we should prepare."
            rows={4}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </>
      )}

      {step === 3 && (
        <>
          <p className={styles.copy}>
            Once you’re on the guest list, you’ll join the night’s chat in the MCR Gents app and under Chats on the
            website, where you can say hello to everyone else who’s going.
          </p>
          {note.trim() ? <p className={styles.request}>Your note for the team: {note.trim()}</p> : null}
          {consentNeedsAttention ? (
            <Note tone="gold" className={styles.block}>
              <p>
                Agree to the club’s promises on <Link href="/profile">your profile</Link> first. Booking opens once
                everything is agreed.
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
            {isSubmitting ? 'Booking…' : 'Count me in'}
          </button>
        )}
        {step > 1 ? (
          <button type="button" className={buttonClass({ variant: 'line' })} onClick={handleBack}>
            Back
          </button>
        ) : null}
      </div>
      {errorLine}
    </NightPanel>
  );
}
