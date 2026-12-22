'use client';

import { useEffect, useId, useState } from 'react';
import Field from '@/components/ui/Field';
import PasswordField from '@/components/ui/PasswordField';
import FormMessage from '@/components/ui/FormMessage';
import { buttonClass } from '@/components/ui/Button';
import { friendlyError } from '@/lib/friendlyError';
import styles from './profile/profile.module.css';

// A new email address and the member's password (POST /api/email/change), on
// the profile and on "Check your email". onDone(email, sent) once it's
// changed (sent false: the link couldn't be emailed); onDone(null) for Cancel.
export default function ChangeEmailForm({ onDone }) {
  const uid = useId();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const emailId = `${uid}-email`;

  useEffect(() => {
    document.getElementById(emailId)?.focus();
  }, [emailId]);

  const change = (setter) => (event) => {
    setError(null);
    setter(event.target.value);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!email.trim()) return setError('Enter your new email address.');
    if (!password) return setError('Enter your password.');
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/email/change', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Your email address wasn’t changed. Please try again.');
      await onDone(data.email, data.sent !== false);
    } catch (err) {
      setError(friendlyError(err));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className={styles.form} noValidate aria-label="Change your email address">
      <Field
        id={emailId}
        label="New email address"
        hint="We’ll send a link to it for you to confirm."
        type="email"
        value={email}
        onChange={change(setEmail)}
        required
        maxLength={254}
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
      />
      <PasswordField id={`${uid}-password`} label="Your password" value={password} onChange={change(setPassword)} autoComplete="current-password" required />
      <FormMessage tone="error">{error}</FormMessage>
      <div className={styles.buttons}>
        <button type="submit" className={buttonClass({ size: 'sm' })} disabled={saving}>
          {saving ? 'Saving…' : 'Change email address'}
        </button>
        <button type="button" className={buttonClass({ variant: 'line', size: 'sm' })} onClick={() => onDone(null)} disabled={saving}>
          Cancel
        </button>
      </div>
    </form>
  );
}
