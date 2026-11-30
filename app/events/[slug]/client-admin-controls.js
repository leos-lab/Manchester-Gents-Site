'use client';

import { useAdminMode } from '@/components/AdminModeProvider';
import LinkButton from '@/components/ui/LinkButton';
import styles from './page.module.css';

// With admin mode on: links to manage this night and its assets.
export default function ClientAdminControls({ isAdmin, slug }) {
  const { adminMode } = useAdminMode();

  if (!isAdmin || !adminMode) {
    return null;
  }

  return (
    <div className={styles.adminControls}>
      <LinkButton href={`/events/${slug}/admin`} variant="line" size="sm">
        Manage this night
      </LinkButton>
      <LinkButton href={`/events/${slug}/assets`} variant="line" size="sm">
        Event assets
      </LinkButton>
    </div>
  );
}
