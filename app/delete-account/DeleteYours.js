'use client';

import { useState } from 'react';
import { DeleteAccount } from '@/components/profile/AccountSettings';
import Button from '@/components/ui/Button';

// A signed-in member deletes their account right here: their profile, which has
// this too, is closed until they've confirmed their email and agreed to the
// community guidelines.
export default function DeleteYours() {
  const [open, setOpen] = useState(false);
  if (open) return <DeleteAccount onCancel={() => setOpen(false)} />;
  return (
    <Button variant="danger" size="sm" onClick={() => setOpen(true)}>
      Delete your account
    </Button>
  );
}
