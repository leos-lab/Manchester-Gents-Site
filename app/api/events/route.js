import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { eventSchema } from '@/lib/validators';
import { pushToUsers } from '@/lib/expoPush';
import { relayWebPush, webPushPathFor } from '@/lib/webPushRelay';
import { browserOnlyIds } from '@/lib/webPushRules';
import { format } from 'date-fns';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function normalizeEventInput(data) {
  const eventData = { ...data };
  if (eventData.startTime === '') {
    delete eventData.startTime;
  }
  if (eventData.startTime) {
    eventData.startTime = new Date(eventData.startTime);
  }
  if (Object.prototype.hasOwnProperty.call(eventData, 'endTime')) {
    if (eventData.endTime === '') {
      eventData.endTime = null;
    }
    eventData.endTime = eventData.endTime ? new Date(eventData.endTime) : null;
  }
  if (Object.prototype.hasOwnProperty.call(eventData, 'signupDeadline')) {
    if (eventData.signupDeadline === '') {
      eventData.signupDeadline = null;
    }
    eventData.signupDeadline = eventData.signupDeadline
      ? new Date(eventData.signupDeadline)
      : null;
  }
  return eventData;
}

// Anyone can read this. Gallery photo ids stay out: Pinstripe serves a photo
// to whoever has its id, and only members may see them.
export async function GET() {
  const events = await prisma.event.findMany({
    where: { published: true, isTest: false },
    omit: { featuredPhotoIds: true, galleryUrl: true },
    orderBy: { startTime: 'asc' }
  });
  return Response.json({ events });
}

export async function POST(request) {
  const session = await requireAuth('ADMIN');
  if (!session.user) {
    return session;
  }
  try {
    const body = await request.json();
    const parsed = eventSchema.parse(body);
    const event = await prisma.event.create({
      data: normalizeEventInput(parsed)
    });
    // Every event has a group chat; members going are in it automatically.
    await prisma.chatRoom.create({ data: { id: `evt_${event.id}`, kind: 'EVENT', eventId: event.id } });
    await announceNewEvent(event).catch((error) => console.error('New event push failed', error));
    return Response.json({ event }, { status: 201 });
  } catch (error) {
    if (error?.name === 'ZodError') {
      const field = error.issues?.[0]?.path?.[0];
      return Response.json({ error: field ? `Check the ${field} field.` : 'Check the night’s details.' }, { status: 400 });
    }
    if (error?.code === 'P2002') {
      return Response.json({ error: 'Another night already uses that web address. Choose a different one.' }, { status: 409 });
    }
    console.error('Create event error:', error);
    return Response.json({ error: 'Unable to create event.' }, { status: 500 });
  }
}

// Lets every member with the app know a new event is open for RSVPs, and
// every member with browser notifications on (their browsers, alongside).
async function announceNewEvent(event) {
  if (!event.published || new Date(event.startTime) <= new Date()) return;
  const members = await prisma.pushToken.findMany({ distinct: ['userId'], select: { userId: true } });
  const appIds = members.map((m) => m.userId);
  const message = {
    title: 'A new Manchester Gents night',
    body: `${event.title} on ${format(new Date(event.startTime), 'EEEE d MMMM')}. Tap to say you’re coming.`,
    data: { eventId: event.id, url: `mcrgents://event/${event.id}` }
  };
  // pushToUsers also reaches the app members' browsers; these are the rest.
  const browserOnly = async () => {
    const browsers = await prisma.webPushSubscription.findMany({ distinct: ['userId'], select: { userId: true } });
    const ids = browserOnlyIds(appIds, browsers.map((b) => b.userId));
    if (ids.length) await relayWebPush(ids, { title: message.title, body: message.body, path: await webPushPathFor(message.data) });
  };
  await Promise.all([
    pushToUsers(appIds, message),
    browserOnly().catch((error) => console.error('New event browser notifications failed', error?.code || error?.message))
  ]);
}
