'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { friendlyError } from '@/lib/friendlyError';
import { call } from './request';
import styles from './Testers.module.css';

// One button's worth of asking the site to do something, then showing the
// page as it is now.
function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState(false);
  const run = async (work) => {
    setBusy(true);
    setProblem('');
    try {
      const words = await work();
      if (words) setProblem(words);
      else setDone(true);
      router.refresh();
    } catch (error) {
      setProblem(friendlyError(error));
    } finally {
      setBusy(false);
    }
  };
  const line = problem ? (
    <span className={styles.problem} role="alert">
      {problem}
    </span>
  ) : null;
  return { busy, done, run, line };
}

export function SendInvitation({ body, name, again = false }) {
  const { busy, done, run, line } = useAction();
  const [dialog, confirm] = useConfirm();
  const send = async () => {
    if (!(await confirm({ title: `${again ? 'Send the invitation again' : 'Send the invitation'}?`, body: `${name} will get a real email with a link to their tester page.`, action: 'Send it' }))) return;
    await run(async () => {
      const { results } = await call('/api/v1/admin/testers', { method: 'POST', body: { ...body, email: true } });
      return results[0]?.problem ? `Not sent: ${results[0].problem}.` : null;
    });
  };
  return (
    <>
      <TextLink disabled={busy || done} onClick={send}>
        {busy ? 'Sending…' : done ? 'Sent' : again ? 'Send again' : 'Send invitation'}
      </TextLink>
      {line}
      {dialog}
    </>
  );
}

export function TakeBack({ id, email }) {
  const { busy, run, line } = useAction();
  const [dialog, confirm] = useConfirm();
  const remove = async () => {
    if (!(await confirm({ title: 'Take back this invitation?', body: `${email} won’t get straight in if they join.`, action: 'Take it back', danger: true }))) return;
    await run(async () => {
      await call(`/api/v1/admin/testers/${encodeURIComponent(id)}`, { method: 'DELETE' });
    });
  };
  return (
    <>
      <TextLink disabled={busy} onClick={remove}>
        {busy ? 'Taking back…' : 'Take back'}
      </TextLink>
      {line}
      {dialog}
    </>
  );
}

// An Android tester waiting for their Google account to be added by hand.
export function GoogleAdded({ id, name, email }) {
  const { busy, run, line } = useAction();
  return (
    <div className={styles.google}>
      {email}
      <small>Add this account in Google Play Console first</small>
      <Button variant="line" size="xs" disabled={busy} onClick={() => run(async () => (await call(`/api/v1/admin/testers/${encodeURIComponent(id)}`, { method: 'PATCH', body: { googleAdded: true } })).notice)}>
        {busy ? 'Emailing…' : `Added, email ${name}`}
      </Button>
      {line}
    </div>
  );
}
