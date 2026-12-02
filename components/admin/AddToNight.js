'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Field from '@/components/ui/Field';
import Button from '@/components/ui/Button';
import { call } from './request';
import a from './admin.module.css';
import { friendlyError } from '@/lib/friendlyError';

// Put a member on a night's guest list (from his member page).
// nights [{ id, title, label }] he isn't on yet.
export default function AddToNight({ memberId, firstName, nights }) {
  const router = useRouter();
  const [nightId, setNightId] = useState(nights[0]?.id || '');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  if (!nights.length) return null;
  async function add() {
    setBusy(true);
    setStatus(null);
    try {
      await call(`/api/admin/events/${nightId}/attendees`, { method: 'POST', body: { userIds: [memberId] } });
      setStatus({ ok: `${firstName} is going to ${nights.find((n) => n.id === nightId)?.title}.` });
      router.refresh();
    } catch (e) {
      setStatus({ error: friendlyError(e) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={a.toolbar} style={{ alignItems: 'flex-end', marginTop: 16 }}>
      <Field as="select" label={`Add ${firstName} to a night`} value={nightId} onChange={(e) => setNightId(e.target.value)} style={{ minWidth: 260 }}>
        {nights.map((n) => (
          <option key={n.id} value={n.id}>
            {n.label}
          </option>
        ))}
      </Field>
      <Button size="sm" onClick={add} disabled={busy || !nightId} style={{ marginBottom: 18 }}>
        {busy ? 'Adding…' : `Add ${firstName}`}
      </Button>
      {status ? <p className={status.error ? a.error : a.status}>{status.error || status.ok}</p> : null}
    </div>
  );
}
