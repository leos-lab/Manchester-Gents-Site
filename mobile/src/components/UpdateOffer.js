import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { usePathname } from 'expo-router';
import * as Updates from 'expo-updates';
import { Alert } from '../lib/alert';
import { MIN_AWAY_MS, dueOnReturn, offerNow } from '../lib/appUpdate';
import { hasDrafts } from '../lib/drafts';
import { isMaintenance } from '../lib/maintenance';
import { photoSends } from '../lib/photoSends';
import { reopenApp } from '../lib/reopenApp';
import { isUrgentManifest } from '../lib/urgentUpdate';

// An update for someone who never closes the app: on coming back to it, it
// looks for one, downloads it quietly, then asks. "Later" leaves it for the
// next time they open the app afresh. The rules are in src/lib/appUpdate.js;
// urgent updates go their own way (UrgentUpdates.js).
export function UpdateOffer() {
  const { isUpdatePending, downloadedUpdate } = Updates.useUpdates();
  const path = usePathname();
  const latest = useRef({});
  useEffect(() => {
    latest.current = { path, pending: isUpdatePending ? downloadedUpdate : null };
  }, [path, isUpdatePending, downloadedUpdate]);

  useEffect(() => {
    let awaySince = null;
    let checkedAt = Date.now();
    let offered = null;
    let looking = false;

    // A new version, or the way back to the one built into the app.
    const download = async () => {
      const found = await Updates.checkForUpdateAsync();
      if (!found.isAvailable && !found.isRollBackToEmbedded) return null;
      const got = await Updates.fetchUpdateAsync();
      return got.isNew || got.isRollBackToEmbedded ? { manifest: got.manifest } : null;
    };

    const offer = (update) => {
      if (!update || isUrgentManifest(update.manifest)) return;
      const id = update.manifest?.id || 'built-in';
      const now = Date.now();
      const busy = hasDrafts() || photoSends.busy() || isMaintenance();
      if (!offerNow({ id, now, path: latest.current.path, busy, active: AppState.currentState === 'active', offered })) return;
      offered = { id, at: now };
      Alert.alert('Update ready', 'We’ve made a few small improvements. The app will reopen in a few seconds and bring you back here.', [
        { text: 'Later', style: 'cancel' },
        { text: 'Reopen now', isPreferred: true, onPress: () => reopenApp(latest.current.path) }
      ]);
    };

    const sub = AppState.addEventListener('change', async (state) => {
      const now = Date.now();
      if (state !== 'active') {
        awaySince ??= now;
        return;
      }
      const away = awaySince === null ? 0 : now - awaySince;
      awaySince = null;
      if (away < MIN_AWAY_MS || looking) return;
      looking = true;
      try {
        let update = latest.current.pending;
        if (dueOnReturn({ away, sinceCheck: now - checkedAt })) {
          checkedAt = now;
          update = (await download()) || update;
        }
        offer(update);
      } catch {
        // No signal, or the server's away: next time.
      } finally {
        looking = false;
      }
    });
    return () => sub.remove();
  }, []);

  return null;
}
