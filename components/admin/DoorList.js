'use client';

import { useEffect, useMemo, useState } from 'react';
import SearchField from '@/components/ui/SearchField';
import Avatar from '@/components/ui/Avatar';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import PersonLine from '@/components/ui/PersonLine';
import EmptyState from '@/components/ui/EmptyState';
import { call, cx } from './request';
import a from './admin.module.css';
import styles from './DoorList.module.css';
import { friendlyError } from '@/lib/friendlyError';

const SYNC_MS = 30_000;

// The door list, for a phone at the door: everyone going, tap a name as he
// arrives (tap again to undo). Several admins can tick at once; the list
// catches up with the others every half a minute.
export default function DoorList({ eventId, eventTitle, rows: initialRows, members }) {
  const [rows, setRows] = useState(initialRows);
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState(() => new Set());
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);

  // Catch up with ticks made on other phones.
  useEffect(() => {
    const sync = () =>
      call(`/api/v1/admin/events/${eventId}`)
        .then(({ attendees }) => {
          const byId = new Map(attendees.map((x) => [x.member.id, x]));
          setRows((list) =>
            list.map((r) => {
              const fresh = byId.get(r.userId);
              return fresh ? { ...r, status: fresh.status, checkedInAt: fresh.checkedInAt } : r;
            })
          );
        })
        .catch(() => {});
    const timer = setInterval(() => document.visibilityState === 'visible' && sync(), SYNC_MS);
    return () => clearInterval(timer);
  }, [eventId]);

  const going = useMemo(() => rows.filter((r) => r.status === 'CONFIRMED').sort((x, y) => x.name.localeCompare(y.name)), [rows]);
  const here = going.filter((r) => r.checkedInAt).length;
  const q = query.trim().toLowerCase().replace(/^@/, '');
  const shown = q ? going.filter((r) => `${r.name} ${r.handle || ''}`.toLowerCase().includes(q)) : going;

  async function tick(row, arrived) {
    setError(null);
    setPending((p) => new Set(p).add(row.userId));
    const before = row.checkedInAt;
    setRows((list) => list.map((r) => (r.userId === row.userId ? { ...r, checkedInAt: arrived ? new Date().toISOString() : null } : r)));
    try {
      const res = await call(`/api/v1/admin/events/${eventId}/door`, { method: 'POST', body: { userId: row.userId, arrived } });
      setRows((list) => list.map((r) => (r.userId === row.userId ? { ...r, checkedInAt: res.checkedInAt } : r)));
    } catch (e) {
      setRows((list) => list.map((r) => (r.userId === row.userId ? { ...r, checkedInAt: before } : r)));
      setError(`${row.name}: ${friendlyError(e)}`);
    } finally {
      setPending((p) => {
        const next = new Set(p);
        next.delete(row.userId);
        return next;
      });
    }
  }

  // Someone not on the list: put him on it (or move him to going), then tick him off.
  async function addAtDoor(member) {
    setError(null);
    const existing = rows.find((r) => r.userId === member.id);
    try {
      if (existing) {
        await call(`/api/admin/events/${eventId}/attendees/${member.id}`, { method: 'PATCH', body: { status: 'CONFIRMED' } });
      } else {
        await call(`/api/admin/events/${eventId}/attendees`, { method: 'POST', body: { userIds: [member.id] } });
      }
      const res = await call(`/api/v1/admin/events/${eventId}/door`, { method: 'POST', body: { userId: member.id, arrived: true } });
      setRows((list) => [
        ...list.filter((r) => r.userId !== member.id),
        { ...(existing || member), userId: member.id, status: 'CONFIRMED', checkedInAt: res.checkedInAt }
      ]);
      setAdding(false);
      setQuery('');
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  return (
    <div className={styles.door}>
      <p className={styles.count} role="status">
        {going.length ? `Tick a name as each gent arrives. ${here} of ${going.length} here.` : 'Nobody to tick off yet.'}
      </p>
      <SearchField action={null} className={styles.search} label="Find a name" placeholder="Find a name" value={query} onChange={(e) => setQuery(e.target.value)} />
      {error ? <p className={a.error}>{error}</p> : null}
      {going.length === 0 ? <EmptyState>Nobody going yet.</EmptyState> : null}
      <ul className={styles.list} aria-label={`Going to ${eventTitle}`}>
        {shown.map((r) => {
          const inside = Boolean(r.checkedInAt);
          return (
            <li key={r.userId}>
              <button
                type="button"
                className={cx(styles.row, inside && styles.in)}
                aria-pressed={inside}
                disabled={pending.has(r.userId)}
                onClick={() => tick(r, !inside)}
              >
                <span className={styles.who}>
                  <Avatar src={r.face} name={r.name} size={30} />
                  <span>
                    {r.name}
                    {r.specialRequests ? <small>{r.specialRequests}</small> : null}
                  </span>
                </span>
                <span className={styles.tick} aria-hidden="true" />
                <span className={a.srOnly}>{inside ? 'Arrived. Tick again to undo.' : 'Not here yet.'}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {q && shown.length === 0 && going.length ? <EmptyState>Nobody going matches “{query}”.</EmptyState> : null}

      {adding ? (
        <AddAtDoor members={members} onList={new Set(going.map((r) => r.userId))} onAdd={addAtDoor} onClose={() => setAdding(false)} initial={query} />
      ) : (
        <p className={styles.more}>
          Not on the list? <TextLink onClick={() => setAdding(true)}>Add someone at the door</TextLink>
        </p>
      )}
    </div>
  );
}

function AddAtDoor({ members, onList, onAdd, onClose, initial }) {
  const [query, setQuery] = useState(initial || '');
  const [busy, setBusy] = useState(null);
  const q = query.trim().toLowerCase().replace(/^@/, '');
  const matches = q ? members.filter((m) => !onList.has(m.id) && `${m.name} ${m.handle || ''}`.toLowerCase().includes(q)).slice(0, 6) : [];
  return (
    <div className={styles.add}>
      <SearchField action={null} label="Who’s at the door?" placeholder="Name or @handle" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
      {q && !matches.length ? <p className={a.hint}>Nobody else matches. He can join on the site, then you can add him.</p> : null}
      <ul className={styles.matches}>
        {matches.map((m) => (
          <li key={m.id}>
            <PersonLine name={m.name} line={m.isPlaceholder ? 'Placeholder profile' : m.handle ? `@${m.handle}` : null} src={m.face} seed={m.id} />
            <Button
              size="xs"
              disabled={Boolean(busy)}
              onClick={async () => {
                setBusy(m.id);
                await onAdd(m);
                setBusy(null);
              }}
            >
              {busy === m.id ? 'Adding…' : `${m.firstName} is here`}
            </Button>
          </li>
        ))}
      </ul>
      <TextLink onClick={onClose}>Close</TextLink>
    </div>
  );
}
