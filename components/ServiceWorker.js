'use client';

import { useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { registerWorker, syncSubscription, workerSupported } from '@/lib/webPushClient';

// The site's service worker (public/sw.js: notifications and the offline
// page), for signed-in members only. On each signed-in load where
// notifications are allowed, this browser's subscription is saved again, or
// made again if it's gone (lib/webPushClient.js). Turning notifications on
// is chat's banner (components/chat/NotificationsBanner.js), never here.
export default function ServiceWorker() {
  const { status } = useSession();
  useEffect(() => {
    if (status !== 'authenticated' || !workerSupported()) return;
    registerWorker()
      .then(() => syncSubscription())
      .catch(() => {
        // No worker this visit: notifications and the offline page wait for the next.
      });
  }, [status]);
  return null;
}
