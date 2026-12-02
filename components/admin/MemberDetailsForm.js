'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Field from '@/components/ui/Field';
import Switch from '@/components/ui/Switch';
import SettingRow from '@/components/ui/SettingRow';
import Button from '@/components/ui/Button';
import { call } from './request';
import a from './admin.module.css';
import { friendlyError } from '@/lib/friendlyError';

// A member's names and contact details, as admins can correct them.
export default function MemberDetailsForm({ member }) {
  const router = useRouter();
  const initial = {
    firstName: member.firstName || '',
    lastName: member.lastName || '',
    preferredName: member.preferredName || '',
    shareFirstName: member.shareFirstName !== false,
    email: member.isPlaceholder ? '' : member.email || '',
    phoneNumber: member.phoneNumber || ''
  };
  const [form, setForm] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e?.target ? e.target.value : e }));
    setStatus(null);
  };

  async function save() {
    if (!form.firstName.trim()) return setStatus({ error: 'Add a first name.' });
    setBusy(true);
    try {
      const body = {
        firstName: form.firstName.trim(),
        preferredName: form.preferredName.trim() || null,
        shareFirstName: form.shareFirstName,
        phoneNumber: form.phoneNumber.trim() || null
      };
      if (form.lastName.trim()) body.lastName = form.lastName.trim();
      if (!member.isPlaceholder && form.email.trim()) body.email = form.email.trim();
      await call(`/api/admin/members/${member.id}`, { method: 'PATCH', body });
      setSaved(form);
      setStatus({ ok: 'Saved.' });
      router.refresh();
    } catch (e) {
      setStatus({ error: friendlyError(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className={a.row3}>
        <Field label="First name" value={form.firstName} onChange={set('firstName')} />
        <Field label="Last name" value={form.lastName} onChange={set('lastName')} />
        <Field label="Goes by" value={form.preferredName} onChange={set('preferredName')} placeholder="Optional" />
      </div>
      <SettingRow
        title={member.firstName ? `Show ${member.firstName}’s full name to members` : 'Show his full name to members'}
        control={<Switch checked={form.shareFirstName} onChange={set('shareFirstName')} label="Show his full name to members" />}
      >
        {`Off: members see only ${form.preferredName ? form.preferredName : member.instagramHandle && !member.instagramHandle.startsWith('noinsta_') ? `@${member.instagramHandle}` : 'the name he goes by'}.`}
      </SettingRow>
      {member.isPlaceholder ? null : (
        <div className={a.row2} style={{ marginTop: 14 }}>
          <Field label="Email" type="email" value={form.email} onChange={set('email')} />
          <Field label="Phone" type="tel" value={form.phoneNumber} onChange={set('phoneNumber')} placeholder="Optional" />
        </div>
      )}
      <div className={a.links}>
        <Button size="sm" onClick={save} disabled={!dirty || busy}>
          {busy ? 'Saving…' : 'Save changes'}
        </Button>
        {status ? <span className={status.error ? a.error : a.status}>{status.error || status.ok}</span> : null}
      </div>
    </div>
  );
}
