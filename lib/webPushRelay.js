import prisma from './prisma';
import { notifyChat } from './chatNotify';
import { eventIdOf, webPushNotices, webPushPath } from './webPushRules';

// Browser notifications for the website's own sends (announcements, night
// reminders, admin alerts). The chat server holds the VAPID private key, so
// each send goes to it as `web_push` notices on the mg_chat channel; it looks
// up the browsers and sends. Only members with a browser subscription are
// named, so most sends are one small notice or none.
export async function relayWebPush(userIds, { title, body, path, urgent = false }) {
  const ids = [...new Set(userIds || [])];
  if (!ids.length) return;
  const subscribed = await prisma.webPushSubscription.findMany({
    where: { userId: { in: ids } },
    distinct: ['userId'],
    select: { userId: true }
  });
  if (!subscribed.length) return;
  for (const notice of webPushNotices(subscribed.map((s) => s.userId), { title, body, path, urgent })) {
    await notifyChat(notice);
  }
}

// The website page a notification opens, from the data the app gets.
export async function webPushPathFor(data = {}) {
  const eventId = !data?.roomId ? eventIdOf(data) : null;
  const event = eventId ? await prisma.event.findUnique({ where: { id: eventId }, select: { slug: true } }).catch(() => null) : null;
  return webPushPath(data, event?.slug || null);
}
