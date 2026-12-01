'use client';

import { useAdminMode } from '@/components/AdminModeProvider';
import styles from './ToggleAdminModeButton.module.css';

export default function ToggleAdminModeButton() {
  const { adminMode, toggleAdminMode } = useAdminMode();

  return (
    <button type="button" className={styles.toggle} onClick={toggleAdminMode}>
      Organiser tools: <span>{adminMode ? 'on' : 'off'}</span>
    </button>
  );
}
