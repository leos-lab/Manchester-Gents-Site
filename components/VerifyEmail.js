'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import ChangeEmailForm from '@/components/ChangeEmailForm';
import { DeleteAccount } from '@/components/profile/AccountSettings';
import Button, { buttonClass } from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import { verifyEmailHref } from '@/lib/emailCheck';
import { friendlyError } from '@/lib/friendlyError';
import { signOutMember } from '@/lib/signOut';
import styles from './AuthForm.module.css';

async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(data?.error || 'That didn’t work. Please try again.'), { code: data?.code });
  return data;
}

// The email check at sign-up (app/verify-email/page.js). With the link's
// `token` it confirms straight away, signed in or not. Without one it's
// "Check your email", which moves on by itself once the address is confirmed,
// here or on another device.
//   next     where to go afterwards
//   appHref  opens the app (lib/emailCheck.js appLink)
//   appOnly  the website is "coming soon": its other pages are closed, so
//            everything points to the app
//   member   { email, verified, linkSent, existing } of whoever is signed in
//            here, or null. linkSent false: no link has gone to this address
//            yet, so the page sends one as it opens. existing: they were a
//            member before we asked people to confirm
export default function VerifyEmail({ token = '', next = '/', appHref, appOnly = false, member = null }) {
  const [view, setView] = useState(token ? 'checking' : appOnly && member?.verified ? 'confirmed' : 'waiting'); // 'checking' | 'confirmed' | 'problem' | 'waiting'
  const [problem, setProblem] = useState(null); // { message, retry }
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token) return undefined;
    let gone = false;
    post('/api/email/verify', { token })
      .then(() => !gone && setView('confirmed'))
      .catch((error) => {
        if (gone) return;
        setProblem({ message: friendlyError(error), retry: !error.code });
        setView('problem');
      });
    return () => {
      gone = true;
    };
  }, [token, attempt]);

  // A full page load: this page's copy of the session still says "not
  // confirmed", and EmailCheckGate would send them straight back here.
  const carryOn = useCallback(() => {
    if (appOnly) setView('confirmed');
    else window.location.replace(next);
  }, [appOnly, next]);

  const openApp = (
    <a href={appHref} className={buttonClass({ variant: 'gold', block: true })}>
      Open the app
    </a>
  );

  if (view === 'checking') {
    return (
      <div className={styles.form}>
        <h2 className={styles.title}>Confirming your email</h2>
        <p role="status" className={styles.intro}>
          One moment…
        </p>
      </div>
    );
  }

  if (view === 'confirmed') {
    return (
      <div className={styles.form}>
        <h2 className={styles.title}>Email confirmed</h2>
        <p role="status" className={styles.success}>
          Thanks, you’re all set.
        </p>
        {openApp}
        {appOnly ? (
          <p className={styles.hint}>The website opens soon. Until then, everything’s in the app.</p>
        ) : member ? (
          <Button variant="line" block onClick={carryOn}>
            Carry on here
          </Button>
        ) : (
          <Button variant="line" block href="/login">
            Sign in on the website
          </Button>
        )}
      </div>
    );
  }

  if (view === 'problem') {
    return (
      <div className={styles.form}>
        <h2 className={styles.title}>That link didn’t work</h2>
        <p role="alert" className={styles.alert}>
          {problem.message}
        </p>
        {problem.retry ? (
          <Button
            block
            onClick={() => {
              setView('checking');
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </Button>
        ) : !member && appOnly ? (
          <>
            <p className={styles.intro}>Open the app and choose “Send it again” to get a new link.</p>
            {openApp}
          </>
        ) : !member ? (
          <Button block href={`/login?redirect=${encodeURIComponent(verifyEmailHref(next))}`}>
            Sign in to get a new link
          </Button>
        ) : member.verified ? (
          <Button block onClick={carryOn}>
            Carry on
          </Button>
        ) : (
          <WaitingActions onConfirmed={carryOn} />
        )}
      </div>
    );
  }

  return <Waiting member={member} onConfirmed={carryOn} />;
}

function Waiting({ member, onConfirmed }) {
  const [email, setEmail] = useState(member?.email || '');
  const [link, setLink] = useState(member?.linkSent === false ? 'sending' : 'sent'); // 'sending' | 'sent' | 'failed'
  const verified = Boolean(member?.verified);
  const asked = useRef(false);

  // None has gone yet (a member from before the check, or the one at sign-up
  // failed): send it now, once.
  useEffect(() => {
    if (verified || link !== 'sending' || asked.current) return;
    asked.current = true;
    post('/api/email/resend')
      .then((data) => (data.emailVerified ? onConfirmed() : setLink('sent')))
      // Another tab has just sent one.
      .catch((error) => setLink(error.code === 'just_sent' ? 'sent' : 'failed'));
  }, [verified, link, onConfirmed]);

  // Confirmed already, or while this page was in the background.
  useEffect(() => {
    if (verified) {
      onConfirmed();
      return undefined;
    }
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      const data = await fetch('/api/v1/me', { cache: 'no-store' })
        .then((res) => res.json())
        .catch(() => null);
      if (data?.me?.emailVerified) onConfirmed();
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [verified, onConfirmed]);

  if (verified) {
    return (
      <div className={styles.form}>
        <h2 className={styles.title}>Email confirmed</h2>
        <p role="status" className={styles.intro}>
          Taking you back…
        </p>
      </div>
    );
  }

  return (
    <div className={styles.form}>
      <h2 className={styles.title}>Check your email</h2>
      {member?.existing ? (
        <p className={styles.intro}>You’re still a member, and everything’s waiting for you. We ask every member to confirm their email address.</p>
      ) : null}
      {link === 'sending' ? (
        <p role="status" className={styles.intro}>
          Sending a link to {email ? <strong>{email}</strong> : 'your email address'}…
        </p>
      ) : link === 'sent' ? (
        <>
          <p role="status" className={styles.intro}>
            We’ve sent a link to {email ? <strong>{email}</strong> : 'your email address'}. Open it to confirm the address is yours, and you’re in.
          </p>
          <p className={styles.hint}>
            Nothing there after a few minutes? Look in junk, or send it again.{member?.existing ? ' If you don’t use that address any more, change it below.' : ''}
          </p>
        </>
      ) : (
        <p role="alert" className={styles.intro}>
          We couldn’t send the link to {email ? <strong>{email}</strong> : 'your email address'}. Choose “Send it again” in a minute, then open the link to confirm the
          address is yours.
        </p>
      )}
      <WaitingActions
        onConfirmed={onConfirmed}
        onSent={(address, sent) => {
          setEmail(address);
          setLink(sent ? 'sent' : 'failed');
        }}
      />
    </div>
  );
}

// Send it again, change the address, sign out, or leave the club.
// onSent(email, sent): a link went to this address, or couldn't be sent.
function WaitingActions({ onConfirmed, onSent }) {
  const [open, setOpen] = useState(null); // 'change' | 'delete' | null
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState(null); // { text, error }

  const resend = async () => {
    setSending(true);
    setMessage(null);
    try {
      const data = await post('/api/email/resend');
      if (data.emailVerified) {
        await onConfirmed();
        return;
      }
      onSent?.(data.email, true);
      setMessage({ text: `We’ve sent a new link to ${data.email}. Any earlier link has stopped working.` });
    } catch (error) {
      setMessage({ text: friendlyError(error), error: true });
    } finally {
      setSending(false);
    }
  };

  const changed = (email, sent) => {
    setOpen(null);
    if (!email) return;
    onSent?.(email, sent);
    if (sent) setMessage({ text: `We’ve sent a link to ${email}.` });
    // "Check your email" says it itself (onSent).
    else if (!onSent) setMessage({ text: `We couldn’t send the link to ${email}. Choose “Send it again” in a minute.`, error: true });
  };

  if (open === 'change') return <ChangeEmailForm onDone={changed} />;
  if (open === 'delete') return <DeleteAccount onCancel={() => setOpen(null)} />;

  const show = (which) => () => {
    setMessage(null);
    setOpen(which);
  };
  return (
    <>
      {message ? (
        <p role={message.error ? 'alert' : 'status'} className={message.error ? styles.alert : styles.success}>
          {message.text}
        </p>
      ) : null}
      <Button block onClick={resend} disabled={sending}>
        {sending ? 'Sending…' : 'Send it again'}
      </Button>
      <Button variant="line" block onClick={show('change')}>
        Change email address
      </Button>
      <TextLink tone="inline" className={styles.textButton} onClick={() => signOutMember({ callbackUrl: '/' })}>
        Sign out
      </TextLink>
      <TextLink tone="mute" className={styles.textButton} onClick={show('delete')}>
        Delete my account
      </TextLink>
    </>
  );
}
