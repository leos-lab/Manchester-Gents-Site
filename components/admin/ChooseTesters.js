'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Avatar from '@/components/ui/Avatar';
import Button from '@/components/ui/Button';
import Field from '@/components/ui/Field';
import FormMessage from '@/components/ui/FormMessage';
import SearchField from '@/components/ui/SearchField';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { friendlyError } from '@/lib/friendlyError';
import { call } from './request';
import styles from './Testers.module.css';

const AT_ONCE = 5; // app/api/v1/admin/testers/route.js
const people = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;

// Tick members to let them into the test and invite them.
//   people [{ id, name, handle, face, search, state, invited }]
export default function ChooseTesters({ people: members }) {
  const router = useRouter();
  const [dialog, confirm] = useConfirm();
  const [q, setQ] = useState('');
  const [chosen, setChosen] = useState(() => new Set());
  const [address, setAddress] = useState('');
  const [progress, setProgress] = useState(null);
  const [message, setMessage] = useState(null);

  const needle = q.trim().toLowerCase().replace(/^@/, '');
  const shown = useMemo(() => members.filter((m) => m.search.includes(needle)), [members, needle]);
  const open = shown.filter((m) => !m.invited);
  const allShown = open.length > 0 && open.every((m) => chosen.has(m.id));
  const total = chosen.size + (address.trim() ? 1 : 0);
  const busy = progress !== null;

  const choose = (ids, on) =>
    setChosen((before) => {
      const after = new Set(before);
      ids.forEach((id) => (on ? after.add(id) : after.delete(id)));
      return after;
    });

  async function approve(email) {
    const to = address.trim();
    if (email) {
      const yes = await confirm({
        title: `Send ${total === 1 ? 'the invitation' : `${total} invitations`}?`,
        body: `${people(total)} will be let into the test now and get a real email with a link to their tester page.`,
        action: total === 1 ? 'Send it' : 'Send them'
      });
      if (!yes) return;
    }
    setMessage(null);
    setProgress(0);
    const ids = [...chosen];
    const batches = [];
    for (let i = 0; i < ids.length; i += AT_ONCE) batches.push({ userIds: ids.slice(i, i + AT_ONCE) });
    if (to) batches.push({ address: to });
    const results = [];
    let failed = null;
    for (const batch of batches) {
      try {
        const data = await call('/api/v1/admin/testers', { method: 'POST', body: { ...batch, email } });
        results.push(...data.results);
        // Done, so pressing it again after a failure doesn't email them twice.
        if (batch.userIds) choose(batch.userIds, false);
        else setAddress('');
        setProgress(results.length);
      } catch (error) {
        failed = friendlyError(error);
        break;
      }
    }
    const problems = results.filter((r) => r.problem).map((r) => `${r.name}: ${r.problem}.`);
    const invited = results.filter((r) => r.invited).length;
    setMessage({
      done: results.length ? `${people(results.length)} approved${email ? `, ${invited} invited` : ''}.` : null,
      error: [...(problems.length ? [`Approved, but not invited. ${problems.join(' ')}`] : []), ...(failed ? [`Stopped there: ${failed} The rest are still ticked.`] : [])].join(' ')
    });
    setProgress(null);
    router.refresh();
  }

  return (
    <div className={styles.pick}>
      <div>
        <SearchField action={null} label="Search members" placeholder="Name, @handle or email" value={q} onChange={(e) => setQ(e.target.value)} />
        <p className={styles.all}>
          <span>{needle ? `${people(shown.length)} found` : people(shown.length)}</span>
          {open.length ? (
            <button type="button" disabled={busy} onClick={() => choose(open.map((m) => m.id), !allShown)}>
              {allShown ? 'Untick them all' : `Tick all ${open.length} not invited yet`}
            </button>
          ) : null}
        </p>
        <ul className={styles.people}>
          {shown.map((m) => (
            <li key={m.id}>
              <label>
                <input type="checkbox" checked={m.invited || chosen.has(m.id)} disabled={m.invited || busy} onChange={(e) => choose([m.id], e.target.checked)} />
                <Avatar src={m.face} name={m.name} size={40} />
                <span className={styles.name}>
                  {m.name}
                  {m.handle ? <small>@{m.handle}</small> : null}
                </span>
                <span className={styles.state}>{m.state}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.panel}>
        <h2 aria-live="polite">{total ? `${people(total)} chosen` : 'Tick the people you want'}</h2>
        <p>They’re approved at once, and get an email with a link to their tester page.</p>
        <Field
          label="Someone who isn’t a member yet"
          hint="They join with this address and get straight in."
          type="email"
          placeholder="Their email address"
          autoComplete="off"
          value={address}
          disabled={busy}
          onChange={(e) => setAddress(e.target.value)}
        />
        <div className={styles.buttons}>
          <Button block disabled={busy || !total} onClick={() => approve(true)}>
            {busy ? `Approving, ${progress} of ${total + progress} done…` : 'Approve and send invitations'}
          </Button>
          <Button block variant="line" size="sm" disabled={busy || !total} onClick={() => approve(false)}>
            Approve without emailing
          </Button>
        </div>
        <FormMessage>{message?.done}</FormMessage>
        <FormMessage tone="error">{message?.error}</FormMessage>
      </div>
      {dialog}
    </div>
  );
}
