'use client';

import { useState } from 'react';
import { buttonClass } from '@/components/ui/Button';
import FormMessage from '@/components/ui/FormMessage';
import { friendlyError } from '@/lib/friendlyError';
import styles from './AgreeButton.module.css';

// "I agree", at the end of the short version of the community guidelines: saves
// it, then goes back to where they were, loaded afresh, so the question
// (components/story) that sent them here is gone, or carries on from the next
// slide.
export default function AgreeButton({ next }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const agree = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acceptTerms: true })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Couldn’t save that. Please try again.');
      window.location.assign(next);
    } catch (err) {
      setError(friendlyError(err));
      setSaving(false);
    }
  };

  return (
    <>
      <button type="button" className={buttonClass({ className: styles.agree })} onClick={agree} disabled={saving}>
        {saving ? 'Saving…' : 'I agree'}
      </button>
      <FormMessage tone="error">{error}</FormMessage>
    </>
  );
}
