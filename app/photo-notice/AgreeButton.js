'use client';

import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { nightButtonClass } from '@/components/night';
import styles from './AgreeButton.module.css';

// "I agree": records the date (POST /api/photo-notice/acknowledge), moves the
// session onto it so the middleware stops sending you here, then goes back
// to where you were.
export default function AgreeButton({ next = '/' }) {
  const { update } = useSession();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const agree = async () => {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch('/api/photo-notice/acknowledge', { method: 'POST' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Your agreement wasn’t saved. Please try again.');
      await update({ photoNoticeAgreedAt: data.photoNoticeAgreedAt });
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(err.message || 'Your agreement wasn’t saved. Please try again.');
      setSaving(false);
    }
  };

  return (
    <>
      <button type="button" className={nightButtonClass({ variant: 'gold' })} onClick={agree} disabled={saving}>
        {saving ? 'Saving…' : 'I agree'}
      </button>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
