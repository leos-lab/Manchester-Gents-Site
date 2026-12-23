'use client';

import { useEffect, useRef, useState } from 'react';
import { getCsrfToken, useSession } from 'next-auth/react';
import { signOutMember } from '@/lib/signOut';

import Section from '@/components/ui/Section';
import PasswordField from '@/components/ui/PasswordField';
import TextLink from '@/components/ui/TextLink';
import SettingRow from '@/components/ui/SettingRow';
import Switch from '@/components/ui/Switch';
import FormMessage from '@/components/ui/FormMessage';
import ConfirmButtons from '@/components/ui/ConfirmButtons';
import styles from './profile.module.css';
import { buttonClass } from '@/components/ui/Button';
import { friendlyError } from '@/lib/friendlyError';

const MIN_PASSWORD = 8; // as sign-up and POST /api/profile/password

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

const DELETE_COPY =
  'This removes your profile, your places at nights and your photos. Messages you’ve sent stay in chats without your name. It can’t be undone.';

// Your account: who you're signed in as, change password (keeps this browser
// signed in, ends the others), sign out, emails about nights and club news,
// chat read receipts, and deleting the account.
export default function AccountSettings({ email, emailNews = true, readReceipts = true }) {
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
          className={buttonClass({ variant: 'line', size: 'sm' })}
          aria-expanded={open === 'password'}
          aria-controls="change-password"
          onClick={() => {
            setStatus(null);
            setOpen(open === 'password' ? null : 'password');
          }}
        >
          Change password
        </button>
        <button type="button" className={buttonClass({ variant: 'line', size: 'sm' })} onClick={() => signOutMember({ callbackUrl: '/' })}>
          Sign out
        </button>
      </div>
      <FormMessage>{status}</FormMessage>
      {open === 'password' ? <ChangePassword onDone={(message) => close('password', message)} /> : null}
      <div className={styles.rows}>
        <EmailNewsRow initial={emailNews} />
        <ReadReceiptsRow initial={readReceipts} />
        <SettingRow
          title="Delete your account"
          stack
          control={
            <button
              type="button"
              ref={deleteButton}
              className={buttonClass({ variant: 'danger', size: 'sm' })}
              aria-expanded={open === 'delete'}
              aria-controls="delete-account"
              onClick={() => {
                setStatus(null);
                setOpen(open === 'delete' ? null : 'delete');
              }}
            >
              Delete your account
            </button>
          }
        >
          {DELETE_COPY}
        </SettingRow>
      </div>
      {open === 'delete' ? <DeleteAccount onCancel={() => close('delete')} /> : null}
    </Section>
  );
}

function ChangePassword({ onDone }) {
  const { update } = useSession();
  useEffect(() => {
    document.getElementById('pw-current')?.focus();
  }, []);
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
        await signOutMember({ callbackUrl: `/login?redirect=${encodeURIComponent('/profile')}` });
        return;
      }
      onDone('Password changed. You’ve been signed out on your other devices and the app.');
    } catch (err) {
      setError(friendlyError(err));
      setSaving(false);
    }
  };

  return (
    <form id="change-password" className={styles.panel} onSubmit={submit} aria-labelledby="change-password-title">
      <h3 id="change-password-title" className={styles.panelTitle}>
        Change your password
      </h3>
      <PasswordField id="pw-current" label="Current password" value={form.current} onChange={set('current')} autoComplete="current-password" required />
      <p className={styles.forgot}>
        <TextLink tone="inline" href="/forgot-password">
          Forgotten it?
        </TextLink>{' '}
        We’ll email you a link to set a new one.
      </p>
      <PasswordField
        id="pw-new"
        label="New password"
        hint={`At least ${MIN_PASSWORD} characters.`}
        value={form.next}
        onChange={set('next')}
        autoComplete="new-password"
        minLength={MIN_PASSWORD}
        required
      />
      <PasswordField id="pw-confirm" label="Type it again" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" required />
      <FormMessage tone="error">{error}</FormMessage>
      <div className={styles.buttons}>
        <button type="submit" className={buttonClass({ size: 'sm' })} disabled={saving}>
          {saving ? 'Saving…' : 'Change password'}
        </button>
        <button type="button" className={buttonClass({ variant: 'line', size: 'sm' })} onClick={() => onDone()} disabled={saving}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// Also on "Check your email" (components/VerifyEmail.js).
export function DeleteAccount({ onCancel }) {
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    document.getElementById('delete-password')?.focus();
  }, []);

  const submit = async (event) => {
    event?.preventDefault();
    if (!password) return setError('Enter your password to delete your account.');
    setDeleting(true);
    setError(null);
    try {
      await send('/api/v1/me', 'DELETE', { password });
      await signOutMember({ callbackUrl: '/' });
    } catch (err) {
      setError(friendlyError(err));
      setDeleting(false);
    }
  };

  return (
    <form id="delete-account" className={`${styles.panel} ${styles.panelDanger}`} onSubmit={submit} aria-labelledby="delete-account-title">
      <h3 id="delete-account-title" className={styles.panelTitle}>
        Delete your account
      </h3>
      <p className={styles.panelText}>Enter your password, then choose Delete my account. Your profile, places and photos go straight away.</p>
      <PasswordField
        id="delete-password"
        label="Your password"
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
        question="Delete it for good?"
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

// "Emails about nights and club news": saved straight away with
// PATCH /api/v1/me { emailNews }. Off until they say yes. Off stops announcements and "haven't
// replied" reminders (app/api/v1/admin/announcements, app/api/admin/
// rsvp-reminders/send); "you're going" reminders and account emails (password
// reset, welcome, app access) always arrive.
function EmailNewsRow({ initial }) {
  const [on, setOn] = useState(Boolean(initial));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const change = async (next) => {
    setOn(next);
    setSaving(true);
    setError(null);
    try {
      await send('/api/v1/me', 'PATCH', { emailNews: next });
    } catch (err) {
      setOn(!next);
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingRow
      title="Emails about nights and club news"
      control={<Switch checked={on} onChange={change} disabled={saving} label="Emails about nights and club news" />}
    >
      {error ? (
        <span role="alert" className={styles.rowError}>
          {error}
        </span>
      ) : on ? (
        'New nights and club news. Reminders for nights you’re going to and account emails always arrive.'
      ) : (
        'Off. Reminders for nights you’re going to and account emails still arrive.'
      )}
    </SettingRow>
  );
}

// "Read receipts" in chat: saved straight away with PATCH /api/v1/me
// { readReceipts }, as the app's Profile switch. Off, nobody sees when you've
// read their messages and you don't see others'. The chat server is told,
// so open chats (here, other browsers, the app) follow at once. Shown at
// once; a failed save goes back to the last setting the server confirmed.
function ReadReceiptsRow({ initial }) {
  const [on, setOn] = useState(initial !== false);
  const saved = useRef(initial !== false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const change = async (next) => {
    setOn(next);
    setSaving(true);
    setError(null);
    try {
      const data = await send('/api/v1/me', 'PATCH', { readReceipts: next });
      saved.current = typeof data?.me?.readReceipts === 'boolean' ? data.me.readReceipts : next;
      setOn(saved.current);
    } catch (err) {
      setOn(saved.current);
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingRow title="Read receipts" control={<Switch checked={on} onChange={change} disabled={saving} label="Read receipts" />}>
      {error ? (
        <span role="alert" className={styles.rowError}>
          {error}
        </span>
      ) : (
        'Turn off to stop sharing when you’ve read messages. You won’t see others’ either.'
      )}
    </SettingRow>
  );
}
