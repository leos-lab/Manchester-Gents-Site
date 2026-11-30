'use client';

import { useRef, useState } from 'react';
import { getCsrfToken, signOut, useSession } from 'next-auth/react';
import { nightButtonClass } from '@/components/night';
import Section from '@/components/ui/Section';
import Field from '@/components/ui/Field';
import TextLink from '@/components/ui/TextLink';
import FormMessage from '@/components/ui/FormMessage';
import ConfirmButtons from '@/components/ui/ConfirmButtons';
import styles from './profile.module.css';

const MIN_PASSWORD = 6; // as sign-up and password reset (lib/validators.js)

async function send(url, method, body) {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || 'Something went wrong. Please try again.');
  return data;
}

// Moves this browser's session onto the member's new session version (see
// lib/sessionVersion.js). Tries NextAuth's update() first; that does nothing
// if this tab already lost its session, so then post to the session endpoint
// directly. Returns true if the browser is still signed in.
async function keepSignedIn(update, sessionProof) {
  if (!sessionProof) return false;
  const viaUpdate = await update({ sessionProof }).catch(() => null);
  if (viaUpdate?.user) return true;
  try {
    const res = await fetch('/api/auth/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csrfToken: await getCsrfToken(), data: { sessionProof } })
    });
    const session = await res.json().catch(() => null);
    return Boolean(session?.user);
  } catch {
    return false;
  }
}

// Your account: who you're signed in as, change password (keeps this browser
// signed in, ends the others), sign out, and a quiet way to delete it.
export default function AccountSettings({ email }) {
  const [open, setOpen] = useState(null); // 'password' | 'delete' | null
  const [status, setStatus] = useState(null);
  const passwordButton = useRef(null);
  const deleteButton = useRef(null);

  const close = (which, message) => {
    setOpen(null);
    setStatus(message || null);
    requestAnimationFrame(() => (which === 'delete' ? deleteButton : passwordButton).current?.focus());
  };

  return (
    <Section id="account" title="Your account" intro={email ? `Signed in as ${email}.` : null}>
      <div className={styles.buttons}>
        <button
          type="button"
          ref={passwordButton}
          className={nightButtonClass({ variant: 'line', size: 'sm' })}
          aria-expanded={open === 'password'}
          aria-controls="change-password"
          onClick={() => {
            setStatus(null);
            setOpen(open === 'password' ? null : 'password');
          }}
        >
          Change password
        </button>
        <button type="button" className={nightButtonClass({ variant: 'line', size: 'sm' })} onClick={() => signOut({ callbackUrl: '/' })}>
          Sign out
        </button>
      </div>
      <FormMessage>{status}</FormMessage>
      {open === 'password' ? <ChangePassword onDone={(message) => close('password', message)} /> : null}
      <p className={styles.leaving}>
        Leaving the club?{' '}
        <TextLink
          tone="danger"
          ref={deleteButton}
          aria-expanded={open === 'delete'}
          aria-controls="delete-account"
          onClick={() => {
            setStatus(null);
            setOpen(open === 'delete' ? null : 'delete');
          }}
        >
          Delete your account
        </TextLink>
        . This removes your profile and your messages, and it can’t be undone.
      </p>
      {open === 'delete' ? <DeleteAccount onCancel={() => close('delete')} /> : null}
    </Section>
  );
}

function ChangePassword({ onDone }) {
  const { update } = useSession();
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const set = (field) => (event) => {
    setError(null);
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.current) return setError('Enter your current password.');
    if (form.next.length < MIN_PASSWORD) return setError(`Your new password must be at least ${MIN_PASSWORD} characters.`);
    if (form.next !== form.confirm) return setError('The new passwords don’t match.');
    setSaving(true);
    setError(null);
    try {
      const { sessionProof } = await send('/api/profile/password', 'POST', {
        currentPassword: form.current,
        newPassword: form.next
      });
      // Other sign-ins have ended; this browser stays signed in, or if that
      // fails, signs in again with the new password.
      if (!(await keepSignedIn(update, sessionProof))) {
        await signOut({ callbackUrl: `/login?redirect=${encodeURIComponent('/profile')}` });
        return;
      }
      onDone('Password changed. You’ve been signed out on your other devices and the app.');
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <form id="change-password" className={styles.panel} onSubmit={submit} aria-labelledby="change-password-title">
      <h3 id="change-password-title" className={styles.panelTitle}>
        Change your password
      </h3>
      <Field id="pw-current" label="Current password" type="password" value={form.current} onChange={set('current')} autoComplete="current-password" required />
      <Field
        id="pw-new"
        label="New password"
        hint={`At least ${MIN_PASSWORD} characters.`}
        type="password"
        value={form.next}
        onChange={set('next')}
        autoComplete="new-password"
        minLength={MIN_PASSWORD}
        required
      />
      <Field id="pw-confirm" label="Type it again" type="password" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" required />
      <FormMessage tone="error">{error}</FormMessage>
      <div className={styles.buttons}>
        <button type="submit" className={nightButtonClass({ size: 'sm' })} disabled={saving}>
          {saving ? 'Saving…' : 'Change password'}
        </button>
        <button type="button" className={nightButtonClass({ variant: 'line', size: 'sm' })} onClick={() => onDone()} disabled={saving}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function DeleteAccount({ onCancel }) {
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (event) => {
    event?.preventDefault();
    if (!password) return setError('Enter your password to delete your account.');
    setDeleting(true);
    setError(null);
    try {
      await send('/api/v1/me', 'DELETE', { password });
      await signOut({ callbackUrl: '/' });
    } catch (err) {
      setError(err.message);
      setDeleting(false);
    }
  };

  return (
    <form id="delete-account" className={`${styles.panel} ${styles.panelDanger}`} onSubmit={submit} aria-labelledby="delete-account-title">
      <h3 id="delete-account-title" className={styles.panelTitle}>
        Delete your account
      </h3>
      <p className={styles.panelText}>
        This removes your profile, your places on the list, your photos and your chats for good. Messages you’ve sent stay in the chats without your name.
      </p>
      <Field
        id="delete-password"
        label="Your password"
        type="password"
        value={password}
        onChange={(e) => {
          setError(null);
          setPassword(e.target.value);
        }}
        autoComplete="current-password"
        required
      />
      <FormMessage tone="error">{error}</FormMessage>
      <ConfirmButtons
        question="Delete your account? This can’t be undone."
        keepLabel="Keep my account"
        confirmLabel="Delete my account"
        busyLabel="Deleting…"
        busy={deleting}
        onKeep={onCancel}
        onConfirm={() => submit()}
      />
    </form>
  );
}
