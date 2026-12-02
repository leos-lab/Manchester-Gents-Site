'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Field from '@/components/ui/Field';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import { call } from './request';
import a from './admin.module.css';
import styles from './GuestList.module.css';
import { friendlyError } from '@/lib/friendlyError';

// Make placeholder profiles for gents known from Instagram who haven't joined
// yet, so they can be added to guest lists. One a line: "Name, @handle".
export default function PlaceholderForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);

  // Back to the button that opened it.
  function close() {
    setOpen(false);
    setTimeout(() => document.getElementById('add-profiles')?.focus(), 0);
  }

  async function submit() {
    const users = [];
    const bad = [];
    for (const line of text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
      const match = /^(.*?)[\s,|\t]+@?([a-z0-9_.]{2,})$/i.exec(line);
      if (!match || !match[1].trim()) {
        bad.push(line);
        continue;
      }
      const name = match[1].replace(/[,|\t]+$/, '').trim();
      const first = name.split(/\s+/)[0];
      users.push({ firstName: first, preferredName: name !== first ? name : null, instagramHandle: match[2].toLowerCase() });
    }
    if (bad.length) {
      setStatus({ error: `Put a name and a handle on each line. Check: ${bad.slice(0, 3).join('; ')}` });
      return;
    }
    if (!users.length) return;
    setBusy(true);
    setStatus(null);
    try {
      const { created, skipped } = await call('/api/admin/placeholders', { method: 'POST', body: { users } });
      const parts = [`Added ${created.length} ${created.length === 1 ? 'profile' : 'profiles'} for people not signed up yet.`];
      if (skipped.length) parts.push(`Skipped ${skipped.map((s) => `@${s.instagramHandle} (${s.reason.toLowerCase()})`).join(', ')}.`);
      setStatus({ ok: parts.join(' ') });
      setText('');
      router.refresh();
    } catch (e) {
      setStatus({ error: friendlyError(e) });
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button id="add-profiles" variant="ghost" onClick={() => setOpen(true)} aria-expanded={false}>
        Add profiles for people not signed up yet
      </Button>
    );
  }
  return (
    <div className={styles.panel} style={{ flexBasis: '100%' }}>
      <Field
        as="textarea"
        label="Gents to add"
        hint="One a line: his name, then his Instagram handle. These profiles are for gents from Instagram who haven’t signed up yet; they can be put on guest lists, and become full members when they sign up with that handle."
        rows={5}
        value={text}
        onChange={(e) => setText(e.target.value)}
        autoFocus
        placeholder={'Hugo Marsh, @hugo.marsh'}
      />
      {status ? <p className={status.error ? a.error : a.status}>{status.error || status.ok}</p> : null}
      <div className={a.links}>
        <Button size="sm" onClick={submit} disabled={busy || !text.trim()}>
          {busy ? 'Making them…' : 'Make the profiles'}
        </Button>
        <TextLink onClick={close}>Close</TextLink>
      </div>
    </div>
  );
}
