'use client';

import { useRef, useState } from 'react';
import { getCsrfToken, signOut, useSession } from 'next-auth/react';
import ui from './profile.module.css';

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

// Account: change password, delete account.
export default function AccountSettings() {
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
    <section className={ui.section} aria-labelledby="account">
      <h2 id="account" className={ui.sectionTitle}>
        Account
      </h2>
      <div className={ui.row}>
        <button
          type="button"
          ref={passwordButton}
          className={ui.secondary}
          aria-expanded={open === 'password'}
          aria-controls="change-password"
          onClick={() => {
            setStatus(null);
            setOpen(open === 'password' ? null : 'password');
          }}
        >
          Change password
        </button>
        <button
          type="button"
          ref={deleteButton}
          className={ui.danger}
          aria-expanded={open === 'delete'}
          aria-controls="delete-account"
          onClick={() => {
            setStatus(null);
            setOpen(open === 'delete' ? null : 'delete');
          }}
        >
          Delete account
        </button>
      </div>
      {status ? (
        <p className={ui.status} role="status">
          {status}
        </p>
      ) : null}
      {open === 'password' ? <ChangePassword onDone={(message) => close('password', message)} /> : null}
      {open === 'delete' ? <DeleteAccount onCancel={() => close('delete')} /> : null}
    </section>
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
    <form id="change-password" className={ui.panel} onSubmit={submit} aria-labelledby="change-password-title">
      <h3 id="change-password-title" className={ui.panelTitle}>
        Change password
      </h3>
      <div className={ui.field}>
        <label htmlFor="pw-current" className={ui.label}>
          Current password
        </label>
        <input id="pw-current" type="password" className={ui.input} value={form.current} onChange={set('current')} autoComplete="current-password" required />
      </div>
      <div className={ui.field}>
        <label htmlFor="pw-new" className={ui.label}>
          New password
        </label>
        <input
          id="pw-new"
          type="password"
          className={ui.input}
          value={form.next}
          onChange={set('next')}
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          aria-describedby="pw-new-hint"
          required
        />
        <p id="pw-new-hint" className={ui.hint}>
          At least {MIN_PASSWORD} characters.
        </p>
      </div>
      <div className={ui.field}>
        <label htmlFor="pw-confirm" className={ui.label}>
          Confirm new password
        </label>
        <input id="pw-confirm" type="password" className={ui.input} value={form.confirm} onChange={set('confirm')} autoComplete="new-password" required />
      </div>
      {error ? (
        <p className={ui.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={ui.row} style={{ marginTop: '1.1rem' }}>
        <button type="submit" className={ui.primary} disabled={saving}>
          {saving ? 'Saving…' : 'Change password'}
        </button>
        <button type="button" className={ui.secondary} onClick={() => onDone()} disabled={saving}>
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
    event.preventDefault();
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
    <form id="delete-account" className={`${ui.panel} ${ui.panelDanger}`} onSubmit={submit} aria-labelledby="delete-account-title">
      <h3 id="delete-account-title" className={ui.panelTitle}>
        Delete your account
      </h3>
      <p className={ui.intro} style={{ marginTop: '0.5rem' }}>
        This removes your profile, RSVPs, photos and chat memberships for good. Messages you’ve sent stay in chats without your name. It can’t be undone.
      </p>
      <div className={ui.field}>
        <label htmlFor="delete-password" className={ui.label}>
          Your password
        </label>
        <input
          id="delete-password"
          type="password"
          className={ui.input}
          value={password}
          onChange={(e) => {
            setError(null);
            setPassword(e.target.value);
          }}
          autoComplete="current-password"
          required
        />
      </div>
      {error ? (
        <p className={ui.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={ui.row} style={{ marginTop: '1.1rem' }}>
        <button type="submit" className={ui.danger} disabled={deleting}>
          {deleting ? 'Deleting…' : 'Delete my account'}
        </button>
        <button type="button" className={ui.secondary} onClick={onCancel} disabled={deleting}>
          Cancel
        </button>
      </div>
    </form>
  );
}
