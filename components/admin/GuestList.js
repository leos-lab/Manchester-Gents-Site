'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Table from '@/components/ui/Table';
import PersonLine from '@/components/ui/PersonLine';
import Chips from '@/components/ui/Chips';
import SearchField from '@/components/ui/SearchField';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import Pill from '@/components/ui/Pill';
import Field from '@/components/ui/Field';
import EmptyState from '@/components/ui/EmptyState';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { shortDate } from '@/lib/adminTime';
import { call } from './request';
import TestSiteWarning from './TestSiteWarning';
import a from './admin.module.css';
import styles from './GuestList.module.css';
import { friendlyError } from '@/lib/friendlyError';
import { ACCOUNT_BLOCKED, PLACE_HELD } from '@/lib/under18';

const GROUPS = [
  ['CONFIRMED', 'Going'],
  ['HELD', PLACE_HELD],
  ['WAITLISTED', 'Waiting list'],
  ['CANCELLED', 'Gave their place back']
];
const SHOW_GOING = 15;

const csvCell = (value) => {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

// A night's guest list: one table grouped into going, places held while we check
// someone's age (lib/under18.js), the waiting list and those who gave their place
// back. Remind, remove, move across, add one gent
// or several, and export.
export default function GuestList({ event, rows: initialRows, members, show, testSite = false }) {
  const router = useRouter();
  const [rows, setRows] = useState(initialRows);
  const [filter, setFilter] = useState(show === 'requests' ? 'requests' : show === 'first' ? 'first' : 'all');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [rowStatus, setRowStatus] = useState({});
  const [busy, setBusy] = useState(null);
  const [panel, setPanel] = useState(null); // 'one' | 'several'
  const [notice, setNotice] = useState(null);
  const [dialog, confirm] = useConfirm();
  // Fresh rows from the server after a refresh.
  useEffect(() => setRows(initialRows), [initialRows]);

  const requests = rows.filter((r) => r.specialRequests).length;
  const firsts = rows.filter((r) => r.nightsBefore === 0 && !r.isPlaceholder).length;
  const q = query.trim().toLowerCase().replace(/^@/, '');
  const visible = rows.filter((r) => {
    if (filter === 'requests' && !r.specialRequests) return false;
    if (filter === 'first' && (r.nightsBefore !== 0 || r.isPlaceholder)) return false;
    if (q && !`${r.name} ${r.handle || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const onList = useMemo(() => new Set(rows.map((r) => r.userId)), [rows]);

  const setStatusFor = (userId, text) => setRowStatus((s) => ({ ...s, [userId]: text }));

  async function act(row, label, fn) {
    setBusy(`${row.userId}:${label}`);
    setStatusFor(row.userId, null);
    try {
      await fn();
    } catch (e) {
      setStatusFor(row.userId, friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  const remind = async (row) => {
    const ok = await confirm({
      title: `Remind ${row.firstName}?`,
      body: `${row.name} gets a reminder about ${event.title}: a notification if he has the app, otherwise an email.`,
      action: `Remind ${row.firstName}`
    });
    if (!ok) return;
    act(row, 'remind', async () => {
      const json = await call('/api/admin/rsvp-reminders/send', { method: 'POST', body: { userId: row.userId, eventId: event.id, kind: 'going' } });
      setStatusFor(row.userId, json.via === 'push' ? `Reminded ${row.firstName} on the app.` : `Emailed ${row.firstName}.`);
    });
  };

  const move = (row, status) =>
    act(row, 'move', async () => {
      await call(`/api/admin/events/${event.id}/attendees/${row.userId}`, { method: 'PATCH', body: { status } });
      setRows((list) => list.map((r) => (r.userId === row.userId ? { ...r, status, checkedInAt: status === 'CONFIRMED' ? r.checkedInAt : null } : r)));
      setStatusFor(row.userId, status === 'CONFIRMED' ? `${row.firstName} is going and has been told.` : null);
      router.refresh();
    });

  const remove = async (row) => {
    const ok = await confirm({
      title: `Take ${row.firstName} off the guest list?`,
      body: `${row.name} won’t be going to ${event.title} any more, and he leaves the night’s chat. He isn’t told automatically.`,
      action: `Remove ${row.firstName}`,
      danger: true
    });
    if (!ok) return;
    act(row, 'remove', async () => {
      await call(`/api/admin/events/${event.id}/attendees/${row.userId}`, { method: 'DELETE' });
      setRows((list) => list.filter((r) => r.userId !== row.userId));
      router.refresh();
    });
  };

  function exportCsv() {
    const header = ['Name', 'Instagram', 'Where he stands', 'Signed up', 'Nights before this one', 'Special requests', 'Arrived'];
    const label = Object.fromEntries(GROUPS);
    const lines = rows.map((r) =>
      [r.name, r.handle ? `@${r.handle}` : '', label[r.status] || r.status, r.signedUpAt.slice(0, 10), r.nightsBefore, r.specialRequests || '', r.checkedInAt ? 'Yes' : '']
        .map(csvCell)
        .join(',')
    );
    const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${event.slug}-guest-list.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function added(message) {
    setNotice(message);
    setPanel(null);
    router.refresh();
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.top}>
        <div className={styles.filters}>
          <SearchField action={null} label="Find a name or @handle" placeholder="Find a name or @handle" value={query} onChange={(e) => setQuery(e.target.value)} />
          <Chips
            label="Show"
            current={filter}
            items={[
              { key: 'all', label: 'Everyone', onClick: () => setFilter('all') },
              { key: 'requests', label: 'Special requests', count: requests, onClick: () => setFilter('requests') },
              { key: 'first', label: 'First night', count: firsts, onClick: () => setFilter('first') }
            ]}
          />
        </div>
        {/* One button style: the main thing in gold, the rest outlined. */}
        <div className={a.links}>
          <Button size="sm" onClick={() => setPanel(panel === 'one' ? null : 'one')} aria-expanded={panel === 'one'}>
            Add a gent
          </Button>
          <Button variant="line" size="sm" onClick={() => setPanel(panel === 'several' ? null : 'several')} aria-expanded={panel === 'several'}>
            Add several from a list
          </Button>
          <Button variant="line" size="sm" onClick={exportCsv} disabled={!rows.length}>
            Export the list
          </Button>
        </div>
      </div>
      {/* Only when a real member would hear: test members (User.isTest) and placeholders don't count. */}
      {rows.some((r) => r.status === 'CONFIRMED' && !r.isPlaceholder && !r.isTest) ? <TestSiteWarning show={testSite} /> : null}

      {notice ? (
        <p className={a.status} role="status">
          {notice}
        </p>
      ) : null}
      {panel === 'one' ? <AddOne event={event} members={members} onList={onList} onDone={added} onCancel={() => setPanel(null)} /> : null}
      {panel === 'several' ? <AddSeveral event={event} onDone={added} onCancel={() => setPanel(null)} /> : null}

      {rows.length === 0 ? (
        <EmptyState>Nobody is on the guest list yet. Members sign up on the night’s page, or add them here.</EmptyState>
      ) : (
        <Table
          fixed
          label={`${event.title} guest list`}
          columns={[
            { label: 'Gent', width: '28%' },
            { label: 'Signed up', width: '14%' },
            { label: 'Nights with us', width: '13%' },
            { label: 'Special requests' },
            { label: '', width: '190px' }
          ]}
        >
          {GROUPS.map(([status, title]) => {
            const group = visible.filter((r) => r.status === status);
            const total = rows.filter((r) => r.status === status).length;
            if (!total && status !== 'CONFIRMED') return null;
            const limited = status === 'CONFIRMED' && !expanded && !q && filter === 'all' ? group.slice(0, SHOW_GOING) : group;
            return [
              <tr key={`${status}-head`} data-group="">
                <td colSpan={5}>
                  {total ? (
                    <>
                      {title} <span className={styles.count}>{total}</span>
                    </>
                  ) : (
                    'No one’s going yet'
                  )}
                  {status === 'WAITLISTED' ? (
                    <span className={styles.groupNote}>Move anyone across yourself; he gets a notification saying he’s in.</span>
                  ) : null}
                </td>
              </tr>,
              ...limited.map((r) => (
                <tr key={r.userId}>
                  <td>
                    <PersonLine
                      name={r.name}
                      line={r.isPlaceholder ? 'Added by us, not signed up yet' : r.handle ? `@${r.handle}` : null}
                      src={r.face}
                      seed={r.userId}
                      href={r.href}
                      note={rowStatus[r.userId] || null}
                    />
                  </td>
                  <td data-label="Signed up">{shortDate(r.signedUpAt)}</td>
                  <td data-label="Nights with us">{r.nightsBefore === 0 && !r.isPlaceholder ? <Pill>First night</Pill> : r.nightsBefore}</td>
                  <td data-label="Special requests">{r.specialRequests || <span className={a.dimText}>None</span>}</td>
                  <td data-align="end">
                    {status === 'CONFIRMED' || status === 'HELD' ? (
                      <>
                        {status === 'CONFIRMED' ? (
                          <TextLink onClick={() => remind(r)} disabled={Boolean(busy) || r.isPlaceholder}>
                            {busy === `${r.userId}:remind` ? 'Reminding…' : 'Remind'}
                          </TextLink>
                        ) : null}
                        <TextLink onClick={() => remove(r)} disabled={Boolean(busy)}>
                          Remove
                        </TextLink>
                      </>
                    ) : status === 'WAITLISTED' ? (
                      <Button size="xs" variant={group[0]?.userId === r.userId ? 'gold' : 'ghost'} onClick={() => move(r, 'CONFIRMED')} disabled={Boolean(busy)}>
                        Move {r.firstName} to going
                      </Button>
                    ) : (
                      <TextLink onClick={() => move(r, 'CONFIRMED')} disabled={Boolean(busy)}>
                        Put back on the list
                      </TextLink>
                    )}
                  </td>
                </tr>
              )),
              limited.length < group.length ? (
                <tr key={`${status}-more`} data-quiet="">
                  <td colSpan={5}>
                    <TextLink onClick={() => setExpanded(true)}>and {group.length - limited.length} more</TextLink>
                  </td>
                </tr>
              ) : null,
              group.length === 0 ? (
                <tr key={`${status}-none`} data-quiet="">
                  <td colSpan={5}>{total ? 'Nobody here matches.' : 'Nobody yet.'}</td>
                </tr>
              ) : null
            ];
          })}
        </Table>
      )}
      {dialog}
    </div>
  );
}

// Add one member or placeholder: search by name or handle.
function AddOne({ event, members, onList, onDone, onCancel }) {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const q = query.trim().toLowerCase().replace(/^@/, '');
  const matches = q ? members.filter((m) => `${m.name} ${m.handle || ''}`.toLowerCase().includes(q)).slice(0, 8) : [];

  async function add(member) {
    setBusy(member.id);
    setError(null);
    try {
      await call(`/api/admin/events/${event.id}/attendees`, { method: 'POST', body: { userIds: [member.id] } });
      onDone(`${member.name} is on the guest list for ${event.title}.`);
    } catch (e) {
      setError(friendlyError(e));
      setBusy(null);
    }
  }

  return (
    <div className={styles.panel}>
      <Field label="Who are you adding?" hint="Search by name or Instagram handle." value={query} onChange={(e) => setQuery(e.target.value)} autoFocus placeholder="Bertie or @bertie_h" />
      {q && matches.length === 0 ? (
        <p className={a.hint}>Nobody matches. To add someone who hasn’t joined yet, use Add several from a list: it makes a profile for him until he signs up.</p>
      ) : null}
      <ul className={styles.matches}>
        {matches.map((m) => (
          <li key={m.id}>
            <PersonLine name={m.name} line={m.isPlaceholder ? 'Placeholder profile' : m.handle ? `@${m.handle}` : null} src={m.face} seed={m.id} />
            {onList.has(m.id) ? (
              <span className={a.dimText}>Already on the list</span>
            ) : (
              <Button size="xs" onClick={() => add(m)} disabled={Boolean(busy)}>
                {busy === m.id ? 'Adding…' : `Add ${m.firstName}`}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {error ? <p className={a.error}>{error}</p> : null}
      <TextLink onClick={onCancel}>Close</TextLink>
    </div>
  );
}

// Add several from a pasted list: one gent a line, "Name, @handle". Anyone
// without an account gets a placeholder profile.
function AddSeveral({ event, onDone, onCancel }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const { stats } = await call(`/api/admin/events/${event.id}/attendees`, { method: 'POST', body: { placeholderTable: text } });
      const parts = [`Added ${stats.added.length} to the guest list.`];
      if (stats.createdPlaceholders.length) parts.push(`${stats.createdPlaceholders.length} new ${stats.createdPlaceholders.length === 1 ? 'profile' : 'profiles'} added for people not signed up yet.`);
      if (stats.already.length) parts.push(`${stats.already.length} ${stats.already.length === 1 ? 'was' : 'were'} already on it.`);
      const blocked = stats.skipped.filter((line) => line.reason === ACCOUNT_BLOCKED).length;
      if (blocked) parts.push(`${blocked} ${blocked === 1 ? 'wasn’t added because their account is' : 'weren’t added because their accounts are'} blocked.`);
      const skipped = stats.skipped.length - blocked;
      if (skipped) parts.push(`${skipped} ${skipped === 1 ? 'line was' : 'lines were'} skipped (no handle).`);
      onDone(parts.join(' '));
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <div className={styles.panel}>
      <Field
        as="textarea"
        label="Paste the list"
        hint="One gent a line: his name, a comma, then his Instagram handle. Anyone without an account gets a profile we add for him until he signs up."
        rows={6}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'Hugo Marsh, @hugo.marsh\nKit Nolan, @kitnolan'}
      />
      {error ? <p className={a.error}>{error}</p> : null}
      <div className={a.links}>
        <Button size="sm" onClick={submit} disabled={busy || !text.trim()}>
          {busy ? 'Adding…' : 'Add them'}
        </Button>
        <TextLink onClick={onCancel}>Cancel</TextLink>
      </div>
    </div>
  );
}
