'use client';

import { useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { forgetSignedOut, registerWorker, syncSubscription, workerSupported } from '@/lib/webPushClient';

// The site's service worker (public/sw.js: notifications and the offline
// page), for signed-in members only. On each signed-in load where
// notifications are allowed, this member's subscription is saved again, or
// made again if it's gone; one that's another member's (a shared computer)
// is removed instead (lib/webPushClient.js). A signed-out load removes any
// subscription left behind. Turning notifications on is chat's banner
// (components/chat/NotificationsBanner.js), never here.
export default function ServiceWorker() {
  const { status, data } = useSession();
  const userId = data?.user?.id || null;
  useEffect(() => {
    if (!workerSupported()) return;
    if (status === 'unauthenticated') {
      forgetSignedOut();
      return;
    }
    if (status !== 'authenticated' || !userId) return;
    registerWorker()
      .then(() => syncSubscription({ userId }))
      .catch(() => {
        // No worker this visit: notifications and the offline page wait for the next.
      });
  }, [status, userId]);
  return null;
}
