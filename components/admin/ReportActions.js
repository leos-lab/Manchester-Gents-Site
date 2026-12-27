'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/ui/Button';
import TextLink from '@/components/ui/TextLink';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { call } from './request';
import a from './admin.module.css';
import { friendlyError } from '@/lib/friendlyError';
import styles from './ReportActions.module.css';

// Remove / Remove and ban / Dismiss for one reported message (every open
// report on it is dealt with together). A photo is hidden already: it can be
// left out, put back, or locked if someone in it may be under 18, all without
// looking at it. Looking is a choice, after a warning, and isn't there for one
// that has been locked (canLook). `stays` says why one can't be put back.
export function ReportActions({ reportId, author, photo = false, canLook = true, stays = null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [dialog, confirm] = useConfirm();
  const name = author?.firstName;
  const [shown, setShown] = useState(false);
  const look = async () => {
    const yes = await confirm({
      title: 'Look at this photo?',
      body: 'You can decide without seeing it. If anything suggests someone in it may be under 18, don’t look: choose “May be under 18” instead. We keep a note of who looked, and when.',
      action: 'Show the photo',
      danger: true
    });
    if (yes) setShown(true);
  };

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
      {stays ? <p className={styles.stays}>{stays}</p> : null}
      {photo && shown ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.photo} src={`/api/admin/chat-reports/${reportId}/photo`} alt="The reported photo" onError={() => { setShown(false); setError('That photo can’t be shown.'); }} />
      ) : null}
      <div className={a.links}>
        <Button variant="ghost" size="sm" disabled={Boolean(busy)} onClick={() => act('remove', photo ? undefined : { title: 'Remove this message?', body: 'It’s deleted for everyone, straight away.', action: 'Remove the message', danger: true })}>
          {busy === 'remove' ? 'Removing…' : photo ? 'Remove for good' : 'Remove message'}
        </Button>
        {author && !author.banned ? (
          <Button
            variant="danger"
            size="sm"
            disabled={Boolean(busy)}
            onClick={() =>
              act('remove_and_ban', {
                title: `Remove the ${photo ? 'photo' : 'message'} and stop ${name} posting?`,
                body: `The ${photo ? 'photo stays hidden from' : 'message is deleted for'} everyone, and ${name} can’t post in any chat until you let them again from their member page.`,
                action: `Remove and ban ${name}`,
                danger: true
              })
            }
          >
            {busy === 'remove_and_ban' ? 'Working…' : `Remove and ban ${name} from chat`}
          </Button>
        ) : null}
        {photo ? (
          <Button
            variant="danger"
            size="sm"
            disabled={Boolean(busy)}
            onClick={() =>
              act('lock', {
                title: 'Lock this photo?',
                body: `Choose this if anyone in it may be under 18. Nobody can open it, admins included.${name ? ` ${name} can’t post in any chat.` : ''} You’ll see how to report it.`,
                action: 'Lock the photo',
                danger: true
              })
            }
          >
            {busy === 'lock' ? 'Locking…' : 'May be under 18'}
          </Button>
        ) : null}
        {stays ? null : (
          <TextLink disabled={Boolean(busy)} onClick={() => act('dismiss', photo ? { title: 'Put this photo back?', body: 'Everyone in the chat can see it again.', action: 'Put it back' } : undefined)}>
            {busy === 'dismiss' ? (photo ? 'Putting it back…' : 'Dismissing…') : photo ? 'Put it back' : 'Dismiss'}
          </TextLink>
        )}
        {photo && canLook && !shown ? (
          <TextLink disabled={Boolean(busy)} onClick={look}>
            Look at the photo
          </TextLink>
        ) : null}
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
