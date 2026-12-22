'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import FormMessage from '@/components/ui/FormMessage';
import TextLink from '@/components/ui/TextLink';
import { blockError, blockQuestion, onBlockElsewhere, sendBlock, tellOtherTabs } from '@/lib/chatBlocks';

// "Block Bertie" or "Unblock Bertie" on a member's profile, beside Report (as
// in the app: neutral words, and it asks before blocking). It goes through
// the chat server, then the page is asked for again: the Message button and
// "You've blocked Bertie" follow from it.
//   me        your id
//   userId, name   the member
//   blocked   whether you've blocked them now
export default function BlockMember({ me, userId, name, blocked }) {
  const router = useRouter();
  const [dialog, confirm] = useConfirm();
  const [isBlocked, setIsBlocked] = useState(blocked);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const latest = useRef(blocked);
  useEffect(() => {
    latest.current = blocked;
    setIsBlocked(blocked);
  }, [blocked]);
  const changed = useCallback(
    (next) => {
      if (latest.current === next) return;
      latest.current = next;
      setIsBlocked(next);
      router.refresh();
    },
    [router]
  );

  // Done in a chat open in another tab.
  useEffect(() => onBlockElsewhere(me, (change) => change.userId === userId && changed(change.blocked)), [me, userId, changed]);

  const change = async () => {
    if (busy) return;
    const next = !isBlocked;
    if (next && !(await confirm(blockQuestion(name)))) return;
    setBusy(true);
    setError(null);
    try {
      await sendBlock({ userId, blocked: next });
      changed(next);
      tellOtherTabs({ by: me, userId, blocked: next });
    } catch (err) {
      setError(blockError(err, { name, blocked: next }));
    } finally {
      setBusy(false);
    }
  };

  // Not `disabled` while busy: the keyboard would lose its place.
  return (
    <>
      <TextLink tone="mute" onClick={change} aria-haspopup={isBlocked ? undefined : 'dialog'} aria-disabled={busy || undefined}>
        {busy ? (isBlocked ? 'Unblocking…' : 'Blocking…') : `${isBlocked ? 'Unblock' : 'Block'} ${name}`}
      </TextLink>
      {dialog}
      <FormMessage tone="error">{error}</FormMessage>
    </>
  );
}
