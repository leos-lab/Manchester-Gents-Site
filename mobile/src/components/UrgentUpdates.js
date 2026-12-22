// Applies an urgent over-the-air update when the app comes back to the front
// (src/lib/urgentUpdate.js). Rendered once by the root layout, only when
// expo-updates is on (not in development or Expo Go).
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as Updates from 'expo-updates';
import { hasDrafts } from '../lib/drafts';
import { forgetKeptPhotos, keepUnsentPhotos, photoSends } from '../lib/photoSends';
import { urgentUpdateStep } from '../lib/urgentUpdate';

export function UrgentUpdates() {
  const { isUpdatePending, downloadedUpdate } = Updates.useUpdates();
  const latest = useRef({ isUpdatePending: false, manifest: undefined });
  useEffect(() => {
    latest.current = { isUpdatePending, manifest: downloadedUpdate?.manifest };
  }, [isUpdatePending, downloadedUpdate]);

  useEffect(() => {
    let awaySince = AppState.currentState === 'active' ? null : Date.now();
    let reloading = false;
    const sub = AppState.addEventListener('change', (nextState) => {
      const step = urgentUpdateStep({ awaySince, nextState, now: Date.now(), hasDrafts: hasDrafts() || photoSends.busy(), ...latest.current });
      awaySince = step.awaySince;
      // Photos that failed don't hold it back, and are there again after it.
      if (step.reload && !reloading && keepUnsentPhotos()) {
        reloading = true;
        Updates.reloadAsync().catch(() => {
          reloading = false;
          forgetKeptPhotos();
        });
      }
    });
    return () => sub.remove();
  }, []);

  return null;
}
