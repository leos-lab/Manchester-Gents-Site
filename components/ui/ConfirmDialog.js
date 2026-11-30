'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { buttonClass } from './Button';
import styles from './ConfirmDialog.module.css';

// "Are you sure?" as a modal dialog, for actions that can't be taken back.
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
      <h2 id={titleId} className={styles.title}>
        {opts.title}
      </h2>
      {opts.body ? <p className={styles.body}>{opts.body}</p> : null}
      <div className={styles.buttons}>
        <button type="button" className={buttonClass({ variant: 'ghost', size: 'sm' })} onClick={() => close(false)}>
          {opts.cancel || 'Cancel'}
        </button>
        {/* eslint-disable-next-line jsx-a11y/no-autofocus */}
        <button type="button" className={buttonClass({ variant: opts.danger ? 'danger' : 'gold', size: 'sm' })} onClick={() => close(true)} autoFocus>
          {opts.action || 'Yes'}
        </button>
      </div>
    </dialog>
  ) : null;

  return [dialog, confirm];
}

export default useConfirm;
