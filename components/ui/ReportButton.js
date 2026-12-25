'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Choices from './Choices';
import Field from './Field';
import FormMessage from './FormMessage';
import TextLink from './TextLink';
import { ButtonRow, buttonClass } from './Button';
import styles from './ReportButton.module.css';
import { friendlyError } from '@/lib/friendlyError';
import { hidingNote, HIDDEN_NOW, REPORT_REASONS, UNDER_18, UNDER_18_NOTE } from '@/lib/reportReasons';

// "Report" on a member's profile or a gallery photo: a small dialog with the
// reason and an optional note, sent to POST /api/v1/reports.
//   kind      'member' | 'photo'
//   targetId  the member's or photo's id; eventId for a photo
//   picture   the address of the profile photo on the page, so a report is never
//             taken to be about one that's put there after it
//   what      the thing in words, for the dialog title ("Bertie", "this photo")
//   className for the trigger (the photo viewer passes its own button style);
//             without one it's a quiet text link
//   onHidden  the picture has gone from everywhere: called as the dialog
//             closes. Without it the page is reloaded.
export default function ReportButton({ kind, targetId, eventId = null, picture = null, what, className, label = 'Report', onHidden }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const hidden = useRef(false);
  const start = () => setOpen(true);
  // Resolves the thank-you, or throws what to say.
  const send = async (reason) => {
    const res = await fetch('/api/v1/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, targetId, eventId: eventId || undefined, picture: picture || undefined, reason })
    });
    const data = await res.json().catch(() => null);
    if (res.status === 409) return data?.error || 'You’ve already reported this. The team will look at it.';
    if (!res.ok) throw new Error(data?.error || 'We couldn’t send your report. Please try again.');
    hidden.current = Boolean(data?.hidden);
    return hidden.current ? HIDDEN_NOW : null;
  };
  const close = () => {
    setOpen(false);
    if (!hidden.current) return;
    hidden.current = false;
    if (onHidden) onHidden();
    else router.refresh();
  };

  const trigger = className ? (
    <button type="button" className={className} onClick={start} aria-haspopup="dialog">
      {label}
    </button>
  ) : (
    <TextLink tone="mute" onClick={start} aria-haspopup="dialog">
      {label}
    </TextLink>
  );

  return (
    <>
      {trigger}
      {open ? (
        <ReportDialog
          what={what}
          send={send}
          // A gallery photo is hidden whatever they choose, a profile photo only for some.
          note={kind === 'photo' ? hidingNote(kind) : null}
          noteFor={kind === 'photo' ? undefined : (reason) => hidingNote(kind, reason, picture)}
          onClose={close}
        />
      ) : null}
    </>
  );
}

// The dialog itself, open for as long as it's rendered (a chat message's menu
// uses it too).
//   send(reason)  sends it; may resolve another thank-you
//   note          a line under the first one ("The photo is hidden …")
//   noteFor(reason)  one under the reasons, once that one is chosen
export function ReportDialog({ what, send: sendReport, note: about = null, noteFor = () => null, onClose }) {
  const ref = useRef(null);
  const titleId = useId();
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  // "Choose what's wrong." sits under the reasons, not with the send errors.
  const [reasonError, setReasonError] = useState(null);
  const reasonId = useId();
  const [done, setDone] = useState(null);

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);

  // Keep the dialog inside the part of the screen the keyboard leaves free
  // (iOS doesn't shrink the page for it), so Send stays in reach.
  useEffect(() => {
    const viewport = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!viewport) return undefined;
    const update = () => {
      const dialog = ref.current;
      if (!dialog) return;
      const layoutHeight = document.documentElement.clientHeight;
      const top = Math.max(0, viewport.offsetTop);
      const bottom = Math.max(0, layoutHeight - (viewport.offsetTop + viewport.height));
      dialog.style.setProperty('--vv-top', `${top}px`);
      dialog.style.setProperty('--vv-bottom', `${bottom}px`);
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);

  const close = () => {
    ref.current?.close();
    onClose();
  };

  const send = async () => {
    if (!reason) {
      setReasonError('Choose what’s wrong.');
      document.getElementById(reasonId)?.focus();
      return;
    }
    setSending(true);
    setError(null);
    try {
      const said = await sendReport(note.trim() ? `${reason}: ${note.trim()}` : reason);
      setDone(said || 'Thanks. The team will look at it.');
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      // Clicks inside the photo viewer shouldn't reach it.
      onClick={(e) => e.stopPropagation()}
    >
      <h2 id={titleId} className={styles.title}>
        Report {what}
      </h2>
      {done ? (
        <>
          <p className={styles.done} role="status">
            {done}
          </p>
          <ButtonRow align="end">
            <button type="button" className={buttonClass({ size: 'sm' })} onClick={close} autoFocus>
              Done
            </button>
          </ButtonRow>
        </>
      ) : (
        <>
          <div className={styles.body}>
            <p className={styles.intro}>Only the team sees reports. We aim to look at every one within 24 hours, and always within 48.{about ? ` ${about}` : ''}</p>
            <Choices
              legend="What’s wrong?"
              column
              id={reasonId}
              error={reasonError}
              value={reason}
              onChange={(value) => {
                setReason(value);
                setReasonError(null);
              }}
              options={REPORT_REASONS.map((r) => ({ value: r, label: r }))}
            />
            {reason === UNDER_18 || noteFor(reason) ? (
              <p className={styles.intro} role="status">
                {[noteFor(reason), reason === UNDER_18 && UNDER_18_NOTE].filter(Boolean).join(' ')}
              </p>
            ) : null}
            <Field
              as="textarea"
              rows={3}
              maxLength={400}
              label="Anything else the team should know? (optional)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              // When the keyboard opens the dialog shrinks: keep the note
              // in view (after the keyboard has finished sliding up).
              onFocus={(e) => {
                const field = e.currentTarget;
                window.setTimeout(() => field.scrollIntoView({ block: 'nearest' }), 300);
              }}
            />
            <FormMessage tone="error">{error}</FormMessage>
          </div>
          {/* Cancel and Send stay put while the reasons and note scroll. */}
          <ButtonRow align="end" className={styles.footer}>
            <button type="button" className={buttonClass({ variant: 'line', size: 'sm' })} onClick={close} disabled={sending}>
              Cancel
            </button>
            <button type="button" className={buttonClass({ size: 'sm' })} onClick={send} disabled={sending}>
              {sending ? 'Sending…' : 'Send report'}
            </button>
          </ButtonRow>
        </>
      )}
    </dialog>
  );
}
