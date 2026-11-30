import { ButtonRow, buttonClass } from './Button';
import styles from './ConfirmButtons.module.css';

// "Are you sure?": the question, an optional quieter line, then the safe
// choice first and the one that does it. Used in place (where the button
// that asked was) and inside useConfirm's dialog (components/ui/ConfirmDialog).
//   question, body, keepLabel ('Cancel'), confirmLabel, busyLabel (while busy)
//   onKeep, onConfirm, busy
//   danger     true (default): the safe choice is gold and the action soft
//              coral; false: a ghost Cancel and a gold action
//   questionAs the question's element ('p'; the dialog passes 'h2' + questionId)
//   align      'end' to right-align the buttons (the dialog)
export default function ConfirmButtons({
  question,
  body,
  keepLabel = 'Cancel',
  confirmLabel = 'Yes',
  busyLabel,
  onKeep,
  onConfirm,
  busy = false,
  danger = true,
  size = 'sm',
  questionAs: Question = 'p',
  questionId,
  autoFocus = false,
  align,
  className
}) {
  return (
    <div className={[styles.confirm, className].filter(Boolean).join(' ')} role={questionId ? undefined : 'group'} aria-label={questionId ? undefined : question}>
      {question ? (
        <Question id={questionId} className={styles.question}>
          {question}
        </Question>
      ) : null}
      {body ? <p className={styles.body}>{body}</p> : null}
      <ButtonRow align={align}>
        <button type="button" className={buttonClass({ variant: danger ? 'gold' : 'ghost', size })} disabled={busy} onClick={onKeep}>
          {keepLabel}
        </button>
        {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
        <button type="button" className={buttonClass({ variant: danger ? 'danger' : 'gold', size })} disabled={busy} onClick={onConfirm} autoFocus={autoFocus}>
          {busy && busyLabel ? busyLabel : confirmLabel}
        </button>
      </ButtonRow>
    </div>
  );
}
