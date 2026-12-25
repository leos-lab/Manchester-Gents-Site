'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { buttonClass } from '@/components/ui/Button';
import FormMessage from '@/components/ui/FormMessage';
import { friendlyError } from '@/lib/friendlyError';

// The button that agrees to the community guidelines as they are now, on their
// profile and in the booking form. The page it's on then shows that they have.
export default function AgreeToGuidelines({ disabled = false, children = 'I agree' }) {
  const router = useRouter();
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
      router.refresh();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <FormMessage tone="error">{error}</FormMessage>
      <button type="button" className={buttonClass({ size: 'sm' })} onClick={agree} disabled={disabled || saving}>
        {saving ? 'Saving…' : children}
      </button>
    </>
  );
}
