// Push notifications to the Manchester Gents app via Expo's push service
// (delivers to iOS via APNs and Android via FCM). Server-side only.
import prisma from './prisma';
import { relayWebPush, webPushPathFor } from './webPushRelay';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

// Shown straight away on both. On an iPhone it also gets through Focus and the
// scheduled summary, once the app has Apple's time-sensitive entitlement; until
// then it arrives like any other. The chat server's copy is in chat-server/src/push.js.
const URGENT = { priority: 'high', interruptionLevel: 'time-sensitive' };

// messages: [{ to, title, body, data }]. Returns how many devices got it.
async function deliver(messages, { urgent }) {
  let delivered = 0;
  const dead = [];
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100);
    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(process.env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {})
        },
        body: JSON.stringify(batch.map(({ to, title, body, data }) => ({ to, title, body, data, sound: 'default', channelId: 'chat', ...(urgent ? URGENT : {}) })))
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.errors) console.error('Expo push refused', res.status, json.errors?.[0]?.code || '');
      (json.data || []).forEach((ticket, idx) => {
        if (ticket?.status === 'ok') delivered += 1;
        else if (ticket?.details?.error === 'DeviceNotRegistered') dead.push(batch[idx].to);
        // Not its message, which can hold the phone's token.
        else console.error('Expo push refused', ticket?.details?.error || 'error');
      });
    } catch (error) {
      console.error('Expo push failed', error);
    }
  }
  if (dead.length) await prisma.pushToken.deleteMany({ where: { token: { in: dead } } });
  return delivered;
}

// The app screen a notification opens (as in mobile/src/lib/push.js).
function pathFor(data = {}) {
  if (typeof data.path === 'string') return data.path;
  if (data.roomId) return `/chat/${data.roomId}`;
  if (data.eventId) return `/event/${data.eventId}`;
  return null;
}

// Also saves each notification to the members' in-app inbox, and sends it to
// their browsers (lib/webPushRelay.js). The count is phones only: a browser
// can't confirm anyone saw it, so it never stands in for the email fallback.
// urgent: a priority notification.
export async function pushToUsers(userIds, { title, body, data, urgent = false }) {
  if (!userIds.length) return 0;
  await prisma.notification
    .createMany({ data: userIds.map((userId) => ({ userId, title, body, path: pathFor(data) })) })
    .catch((error) => console.error('Saving notifications failed', error));
  // Alongside the phones, never failing them; awaited so a serverless
  // request doesn't end before the notice is out.
  const browsers = webPushPathFor(data)
    .then((path) => relayWebPush(userIds, { title, body, path, urgent }))
    .catch((error) => console.error('Browser notifications failed', error?.code || error?.message || error));
  const tokens = await prisma.pushToken.findMany({ where: { userId: { in: userIds } }, select: { token: true } });
  const [delivered] = await Promise.all([deliver(tokens.map((t) => ({ to: t.token, title, body, data })), { urgent }), browsers]);
  return delivered;
}

export async function hasPushToken(userId) {
  return (await prisma.pushToken.count({ where: { userId } })) > 0;
}
