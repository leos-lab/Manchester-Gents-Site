'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { friendlyError } from '@/lib/friendlyError';
import { call } from './request';
import a from './admin.module.css';
import styles from './LockedPhotos.module.css';

// At the top of the page of a member who's said they're under 18: what's
// happened, and what an admin can do. The words are lib/under18.js's, as in the
// app. `box` is null for everyone else, and once they're unblocked: this stays,
// for anything the admin should know then.
export default function Under18Box({ memberId, box }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [dialog, confirm] = useConfirm();

  async function unblock() {
    const { label, title, body } = box.unblock;
    if (!(await confirm({ title, body, action: label }))) return;
    setBusy(true);
    setError(null);
    try {
      const done = await call(`/api/admin/members/${memberId}/under-18`, { method: 'DELETE' });
      setNotice(done.notice || null);
      router.refresh();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  if (!box) return notice ? <p className={a.status} role="status">{notice}</p> : null;
  return (
    <section className={styles.section}>
      <h2 className={styles.title}>{box.title}</h2>
      <p className={styles.lead}>{box.lead}</p>
      <ul className={styles.steps} style={{ marginTop: 8, listStyle: 'disc' }}>
        {box.points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
      <div className={styles.mistake}>
        <div>
          <b>{box.mistake}</b>
          <p>{box.remove}</p>
        </div>
        <Button variant="line" size="sm" onClick={unblock} disabled={busy}>
          {box.unblock.label}
        </Button>
      </div>
      {error ? <p className={a.error} role="alert">{error}</p> : null}
      {dialog}
    </section>
  );
}
