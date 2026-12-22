'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import FormMessage from '@/components/ui/FormMessage';
import TextLink from '@/components/ui/TextLink';
import { askBlocked, blockError, blockQuestion, createBlockList, onBlockElsewhere, sendBlock, tellOtherTabs } from '@/lib/chatBlocks';

// "Block Bertie" or "Unblock Bertie" on a member's profile, beside Report (as
// in the app: neutral words, and it asks before blocking). It goes through
// the chat server, then the page is asked for again: the Message button and
// "You've blocked Bertie" follow from it.
//   me        your id
//   userId, name   the member
//   blocked   whether you've blocked them, as the page was told
export default function BlockMember({ me, userId, name, blocked }) {
  const router = useRouter();
  const [dialog, confirm] = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [isBlocked, setIsBlocked] = useState(blocked);
  const blocksChanged = useRef(null);
  const [blocks] = useState(() =>
    createBlockList({ ids: blocked ? [userId] : [], load: askBlocked, onChange: (change) => blocksChanged.current(change) })
  );
  // Only for a change to this member's: the page is asked for once each time.
  blocksChanged.current = ({ added, removed }) => {
    if (!added.includes(userId) && !removed.includes(userId)) return;
    setIsBlocked(blocks.ids.has(userId));
    setError(null);
    router.refresh();
  };
  useEffect(() => blocks.set(userId, blocked), [blocks, userId, blocked]);

  // Done in a chat open in another tab.
  useEffect(() => onBlockElsewhere(me, (change) => blocks.set(change.userId, change.blocked)), [blocks, me]);
  // Back to this page shows it as it was before: they may have been blocked or
  // unblocked in a chat since. `pageshow` is for Back from another site.
  useEffect(() => {
    const onShow = (e) => e.persisted && blocks.sync();
    blocks.sync();
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('pageshow', onShow);
      blocks.stop();
    };
  }, [blocks]);

  const change = async () => {
    if (busy) return;
    const next = !isBlocked;
    if (next && !(await confirm(blockQuestion(name)))) return;
    setBusy(true);
    setError(null);
    try {
      await sendBlock({ userId, blocked: next });
      blocks.set(userId, next);
      tellOtherTabs({ by: me, userId, blocked: next });
    } catch (err) {
      setError(blockError(err, { name, blocked: next }));
      if (err.unsure) blocks.sync();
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
