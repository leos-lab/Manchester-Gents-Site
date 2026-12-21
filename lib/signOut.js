'use client';

import { signOut } from 'next-auth/react';
import { forgetSubscription } from './webPushClient';

// Every sign-out on the website: this browser's notifications are removed
// first (best effort and quick, so signing out never waits on it or fails
// because of it; lib/webPushClient.js), then next-auth's signOut.
export async function signOutMember(options) {
  await forgetSubscription();
  return signOut(options);
}
