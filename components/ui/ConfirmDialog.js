'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import ConfirmButtons from './ConfirmButtons';
import styles from './ConfirmDialog.module.css';

// "Are you sure?" as a modal dialog, for actions that can't be taken back.
// The words and buttons are ConfirmButtons, as used in place elsewhere.
//
//   const [dialog, confirm] = useConfirm();
//   if (await confirm({ title, body, action: 'Remove Bertie', danger: true })) …
//   … render {dialog} somewhere in the component.
//
// title, body, action (the confirm button's words), cancel ('Cancel'),
// danger (coral button). Resolves true or false.
export function useConfirm() {
  const ref = useRef(null);
  const resolver = useRef(null);
  const [opts, setOpts] = useState(null);
  const titleId = useId();

  useEffect(() => {
    if (opts && ref.current && !ref.current.open) ref.current.showModal();
  }, [opts]);

  const close = useCallback((answer) => {
    ref.current?.close();
    resolver.current?.(answer);
    resolver.current = null;
    setOpts(null);
  }, []);

  const confirm = useCallback(
    (next) =>
      new Promise((resolve) => {
        resolver.current?.(false);
        resolver.current = resolve;
        setOpts(next);
      }),
    []
  );

  const dialog = opts ? (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close(false);
      }}
    >
      <ConfirmButtons
        question={opts.title}
        questionAs="h2"
        questionId={titleId}
        body={opts.body}
        keepLabel={opts.cancel || 'Cancel'}
        confirmLabel={opts.action || 'Yes'}
        danger={Boolean(opts.danger)}
        onKeep={() => close(false)}
        onConfirm={() => close(true)}
        autoFocus
        align="end"
      />
    </dialog>
  ) : null;

  return [dialog, confirm];
}

export default useConfirm;
