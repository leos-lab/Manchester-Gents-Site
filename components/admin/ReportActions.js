'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { call } from './request';
import a from './admin.module.css';
import { friendlyError } from '@/lib/friendlyError';

// Remove / Remove and ban / Dismiss for one reported message (every open
// report on it is dealt with together).
export function ReportActions({ reportId, author }) {
  const router = useRouter();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [dialog, confirm] = useConfirm();
  const name = author?.firstName;

  async function act(action, ask) {
    if (ask && !(await confirm(ask))) return;
    setBusy(action);
    setError(null);
    try {
      await call(`/api/admin/chat-reports/${reportId}`, { method: 'POST', body: { action } });
      router.replace('/admin/chat-reports');
      router.refresh();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(null);
    }
  }

  return (
    <>
      <div className={a.links}>
        <Button variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => act('remove', { title: 'Remove this message?', body: 'It’s deleted for everyone, straight away.', action: 'Remove the message', danger: true })}>
          {busy === 'remove' ? 'Removing…' : 'Remove message'}
        </Button>
        {author && !author.banned ? (
          <Button
            variant="danger"
            size="sm"
            disabled={Boolean(busy)}
            onClick={() =>
              act('remove_and_ban', {
                title: `Remove the message and stop ${name} posting?`,
                body: `The message is deleted for everyone, and ${name} can’t post in any chat until you let him again from his member page.`,
                action: `Remove and ban ${name}`,
                danger: true
              })
            }
          >
            {busy === 'remove_and_ban' ? 'Working…' : `Remove and ban ${name} from chat`}
          </Button>
        ) : null}
        <TextLink disabled={Boolean(busy)} onClick={() => act('dismiss')}>
          {busy === 'dismiss' ? 'Dismissing…' : 'Dismiss'}
        </TextLink>
      </div>
      {error ? <p className={a.error}>{error}</p> : null}
      {dialog}
    </>
  );
}

// "Let Kit post again": lifts a chat ban.
export function LiftBan({ userId, firstName }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  return (
    <>
      <TextLink
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await call(`/api/admin/members/${userId}/chat-ban`, { method: 'DELETE' });
            router.refresh();
          } catch (e) {
            setError(friendlyError(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Lifting the ban…' : `Let ${firstName} post again`}
      </TextLink>
      {error ? <span className={a.error}> {error}</span> : null}
    </>
  );
}
