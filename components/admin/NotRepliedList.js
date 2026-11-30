'use client';

import { useState } from 'react';
import SearchField from '@/components/ui/SearchField';
import Table from '@/components/ui/Table';
import PersonLine from '@/components/ui/PersonLine';
import TextLink from '@/components/ui/TextLink';
import EmptyState from '@/components/ui/EmptyState';
import { call } from './request';
import a from './admin.module.css';

const SHOW = 12;

// Members who haven't replied to a night, each with a reminder of his own
// (a notification if he has the app, otherwise an email).
export default function NotRepliedList({ eventId, people }) {
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const [sent, setSent] = useState({});
  const [busy, setBusy] = useState(null);
  const q = query.trim().toLowerCase().replace(/^@/, '');
  const matches = q ? people.filter((p) => `${p.name} ${p.handle || ''}`.toLowerCase().includes(q)) : people;
  const shown = all || q ? matches : matches.slice(0, SHOW);

  async function remind(p) {
    setBusy(p.id);
    try {
      const res = await call('/api/admin/rsvp-reminders/send', { method: 'POST', body: { userId: p.id, eventId } });
      setSent((s) => ({ ...s, [p.id]: res.via === 'push' ? 'Reminded on the app.' : 'Emailed.' }));
    } catch (e) {
      setSent((s) => ({ ...s, [p.id]: e.message }));
    } finally {
      setBusy(null);
    }
  }

  if (!people.length) return <EmptyState>Everyone has replied.</EmptyState>;
  return (
    <>
      <SearchField action={null} label="Search name or @handle" placeholder="Search name or @handle" value={query} onChange={(e) => setQuery(e.target.value)} />
      <Table label="Haven’t replied">
        {shown.map((p) => (
          <tr key={p.id}>
            <td>
              <PersonLine name={p.name} line={p.handle ? `@${p.handle}` : null} src={p.face} seed={p.id} href={p.href} note={sent[p.id] || null} />
            </td>
            <td data-label="">{p.lastCame}</td>
            <td data-align="end">
              <TextLink onClick={() => remind(p)} disabled={Boolean(busy) || Boolean(sent[p.id])}>
                {busy === p.id ? 'Reminding…' : 'Remind'}
              </TextLink>
            </td>
          </tr>
        ))}
      </Table>
      {shown.length < matches.length ? (
        <p className={a.more}>
          <TextLink onClick={() => setAll(true)}>and {matches.length - shown.length} more</TextLink>
        </p>
      ) : null}
    </>
  );
}
