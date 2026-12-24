// Expo push notifications. Works for both iOS (APNs) and Android (FCM) once the
// app's credentials are configured in EAS; no Apple/Google keys live here.
const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

// Shown straight away; see lib/expoPush.js, which has the website's copy.
const URGENT = { priority: 'high', interruptionLevel: 'time-sensitive' };

export function createPusher({ store, accessToken, log = console }) {
  return async function sendPush(targets, { title, body, data, threadId, urgent = false }) {
    // Phones only: browsers go through webPush.js. A target with no kind is a phone.
    const phones = targets.filter((t) => (t.kind ?? 'expo') === 'expo' && t.token);
    const byToken = new Map(phones.map((t) => [t.token, t]));
    const tokens = [...byToken.keys()];
    const dead = [];
    for (let i = 0; i < tokens.length; i += 100) {
      const batch = tokens.slice(i, i + 100).map((to) => ({
        to,
        title,
        body,
        data,
        sound: 'default',
        // Groups each event's messages together in Notification Centre.
        threadId,
        channelId: 'chat',
        ...(urgent ? URGENT : {})
      }));
      try {
        const res = await fetch(EXPO_PUSH_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
          },
          body: JSON.stringify(batch)
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok === false || json.errors) log.error('push refused', res.status, json.errors?.[0]?.code || '');
        (json.data || []).forEach((ticket, idx) => {
          if (ticket?.status !== 'error') return;
          if (ticket.details?.error === 'DeviceNotRegistered') dead.push(batch[idx].to);
          // Not its message, which can hold the phone's token.
          else log.error('push refused', ticket.details?.error || 'error');
        });
      } catch (error) {
        log.error('push batch failed', error?.message || error);
      }
    }
    if (dead.length) await store.deletePushTokens(dead);
  };
}
