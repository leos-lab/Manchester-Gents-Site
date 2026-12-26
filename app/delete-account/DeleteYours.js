'use client';

import { useState } from 'react';
import { DeleteAccount } from '@/components/profile/AccountSettings';
import Button from '@/components/ui/Button';
import styles from './DeleteYours.module.css';

// A signed-in member deletes their account right here: their profile, which has
// this too, is closed until they've confirmed their email and agreed to the
// community guidelines.
export default function DeleteYours() {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.yours}>
      {open ? (
        <DeleteAccount onCancel={() => setOpen(false)} />
      ) : (
        <Button variant="danger" size="sm" onClick={() => setOpen(true)}>
          Delete your account
        </Button>
      )}
    </div>
  );
}
