'use client';

import styles from './Switch.module.css';

// An on/off switch (role="switch"). Put the words beside it (SettingRow).
//   checked, onChange(next), label (accessible name), disabled
export default function Switch({ checked, onChange, label, disabled = false, id, className }) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={Boolean(checked)}
      aria-label={label}
      className={[styles.switch, className].filter(Boolean).join(' ')}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
    >
      <i />
    </button>
  );
}
