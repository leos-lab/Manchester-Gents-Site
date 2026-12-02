'use client';

import { useAdminMode } from '@/components/AdminModeProvider';
import styles from './ToggleAdminModeButton.module.css';

// Organiser tools on the member pages (Manage this night, Sharing): a switch,
// gold when on, like the switches in Settings.
export default function ToggleAdminModeButton() {
  const { adminMode, toggleAdminMode } = useAdminMode();

  return (
    <button type="button" role="switch" aria-checked={Boolean(adminMode)} className={styles.toggle} onClick={toggleAdminMode}>
      Organiser tools
      <i className={styles.track} aria-hidden="true">
        <i />
      </i>
    </button>
  );
}
