'use client';

import { useEffect, useId, useRef, useState } from 'react';
import SettingRow from '@/components/ui/SettingRow';
import Switch from '@/components/ui/Switch';
import { buttonClass } from '@/components/ui/Button';
import { noteUpdate } from '@/lib/chatReceipts';
import styles from './ChatApp.module.css';

// The one-time note about read receipts (the spec's "a one-time note with a
// switch"), as the app's src/components/chat/ReadReceiptsNote.js: shown once
// per member, the first time they open chat after the launch, wherever they
// see it first.
//
// It opens, as a modal dialog, when:
//   - the chat server's `ready` has come, and says `readReceiptsNoteSeen`
//     is false (a server that doesn't send it shows nothing);
//   - no other dialog or message menu is open (a confirmation, the emoji
//     picker, Message info, a message's menu): it waits until there's none;
//   - it hasn't opened yet for this member since the page loaded.
// Done (or Escape, or a click on the backdrop) marks the note seen and saves
// the switch, with PATCH /api/v1/me. Until the member touches it, the switch
// follows the setting (another device may change it while this is open),
// and read receipts are only sent if the member changed them here
// (noteUpdate in lib/chatReceipts.js). If the save fails, the note is closed
// for this visit and comes back next time. Seen in another tab (or the app)
// while it's open here, with the switch untouched: it just closes, with
// nothing to save.

// Other dialogs and message menus it waits for.
const OTHERS_OPEN = 'dialog[open], details[data-pop][open]';

// Members it has opened for since the page loaded.
const opened = new Set();
// A moment after chat is ready, so it doesn't open in the middle of the
// first chat loading; then a check every second while another dialog is up.
const SETTLE_MS = 600;
const RETRY_MS = 1000;

async function patchMe(update) {
  const res = await fetch('/api/v1/me', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(update)
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || 'Something went wrong. Please try again.');
  return data;
}

//   chatUser  the chat server's user ({ id, readReceipts, readReceiptsNoteSeen })
//   onSaved(settings)  the saved settings, for the chat to use straight away
//   onError(message)   when turning receipts off didn't happen
export default function ReadReceiptsNote({ chatUser, onSaved, onError }) {
  const dialogRef = useRef(null);
  const doneRef = useRef(null);
  const titleId = useId();
  const id = chatUser?.id;
  const due = Boolean(id) && chatUser.readReceiptsNoteSeen === false && !opened.has(id);
  const [showing, setShowing] = useState(false);

  useEffect(() => {
    if (!due || showing) return undefined;
    let timer = null;
    const tryOpen = () => {
      if (opened.has(id)) return;
      if (document.querySelector(OTHERS_OPEN)) {
        timer = setTimeout(tryOpen, RETRY_MS);
        return;
      }
      opened.add(id);
      setShowing(true);
    };
    timer = setTimeout(tryOpen, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [due, showing, id]);

  const current = chatUser?.readReceipts !== false;
  const [on, setOn] = useState(current);
  const [busy, setBusy] = useState(false);
  const touched = useRef(false);
  const saved = useRef(false);
  useEffect(() => {
    if (!touched.current) setOn(current);
  }, [current]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!showing || !dialog || dialog.open) return;
    dialog.showModal();
    // Done first, so a stray Space doesn't flip the switch.
    doneRef.current?.focus();
  }, [showing]);

  const change = (value) => {
    touched.current = true;
    setOn(value);
  };

  // Seen elsewhere meanwhile, and nothing changed here: close, no PATCH.
  const seenElsewhere = chatUser?.readReceiptsNoteSeen === true;
  useEffect(() => {
    if (!showing || !seenElsewhere || touched.current || saved.current) return;
    saved.current = true;
    dialogRef.current?.close();
    setShowing(false);
  }, [showing, seenElsewhere]);

  // Done, Escape or the backdrop: save once, then close.
  const finish = async () => {
    if (saved.current) return;
    saved.current = true;
    setBusy(true);
    const update = noteUpdate({ touched: touched.current, chosen: on, current });
    try {
      const { me } = await patchMe(update);
      onSaved({
        ...(typeof me?.readReceipts === 'boolean' ? { readReceipts: me.readReceipts } : 'readReceipts' in update ? { readReceipts: update.readReceipts } : null),
        readReceiptsNoteSeen: true
      });
    } catch {
      // Closed for now; it comes back next time. Turning them off didn't
      // happen, so say so (anything else changed nothing).
      if (update.readReceipts === false) {
        onError('Couldn’t turn read receipts off. They’re still on. You can turn them off in your profile, or we’ll ask again next time you open chat.');
      }
    } finally {
      dialogRef.current?.close();
      setBusy(false);
      setShowing(false);
    }
  };

  if (!showing) return null;
  return (
    <dialog
      ref={dialogRef}
      className={styles.note}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        finish();
      }}
      // A click on the backdrop (the dialog itself, outside its words) counts as Done.
      onClick={(e) => e.target === e.currentTarget && finish()}
    >
      <div className={styles.noteBody}>
        <h2 id={titleId}>People can now see when you’ve read their messages</h2>
        <SettingRow
          title="Read receipts"
          control={<Switch checked={on} onChange={change} disabled={busy} label="Read receipts" />}
        >
          Turn off to stop sharing when you’ve read messages. You won’t see others’ either. You can change this later in your profile.
        </SettingRow>
        <div className={styles.noteButtons}>
          <button type="button" ref={doneRef} className={buttonClass({ size: 'sm' })} onClick={finish} disabled={busy}>
            {busy ? 'Saving…' : 'Done'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
