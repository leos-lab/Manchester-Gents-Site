'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import TextLink from '@/components/ui/TextLink';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { call } from './request';
import a from './admin.module.css';
import { friendlyError } from '@/lib/friendlyError';

// "Publish" on a draft night: members can then see it and sign up.
export default function PublishButton({ eventId, title }) {
  const router = useRouter();
  const [dialog, confirm] = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const publish = async () => {
    const ok = await confirm({
      title: `Publish ${title}?`,
      body: 'Members will see it on the site and in the app, and can sign up straight away.',
      action: 'Publish'
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await call(`/api/events/${eventId}`, { method: 'PUT', body: { published: true } });
      router.refresh();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <TextLink tone="gold" onClick={publish} disabled={busy}>
        {busy ? 'Publishing…' : 'Publish'}
      </TextLink>
      {error ? <span className={a.error}>{error}</span> : null}
      {dialog}
    </>
  );
}
