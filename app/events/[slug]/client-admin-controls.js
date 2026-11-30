'use client';

import { useAdminMode } from '@/components/AdminModeProvider';
import Button, { ButtonRow } from '@/components/ui/Button';
import styles from './page.module.css';

// With admin mode on: links to manage this night and its Sharing tab (share
// cards and promo photos).
export default function ClientAdminControls({ isAdmin, slug }) {
  const { adminMode } = useAdminMode();

  if (!isAdmin || !adminMode) {
    return null;
  }

  return (
    <ButtonRow className={styles.adminControls}>
      <Button href={`/events/${slug}/admin`} variant="line" size="sm">
        Manage this night
      </Button>
      <Button href={`/events/${slug}/admin?tab=sharing`} variant="line" size="sm">
        Sharing
      </Button>
    </ButtonRow>
  );
}
