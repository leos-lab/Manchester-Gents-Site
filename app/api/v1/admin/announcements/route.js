import { z } from 'zod';
import prisma from '@/lib/prisma';
import { v1, ApiError } from '@/lib/apiV1';
import { pushToUsers } from '@/lib/expoPush';
import { notifyChat } from '@/lib/chatNotify';
import { getDisplayName } from '@/lib/displayName';
import { getBaseUrl } from '@/lib/appUrl';
import { sendMessageEmails } from '@/lib/adminMessages';
import { emailNight } from '@/lib/email';
import { WRITE_TO_WHERE, notRepliedWhere } from '@/lib/memberCounts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const COMMUNITY_ROOM_ID = 'community'; // chat-server/src/store.js

const schema = z
  .object({
    title: z.string().trim().min(2, 'Add a title.').max(80),
    body: z.string().trim().min(2, 'Add a message.').max(1000),
    // What it's about: an event, or null for general news.
    eventId: z.string().min(1).nullable().optional(),
    // ALL members, members GOING to the event, or members who have NOT_RSVPED to it.
    audience: z.enum(['ALL', 'GOING', 'NOT_RSVPED']),
    // Also email the members in the audience who don't have the app. Off
    // unless asked for: dev and UAT send real emails.
    email: z.boolean().optional().default(false)
  })
  .refine((a) => a.audience === 'ALL' || a.eventId, {
    message: 'Choose the event this is about.',
    path: ['eventId']
  });

async function audienceIds(audience, eventId) {
  const members = WRITE_TO_WHERE;
  if (audience === 'GOING') {
    const going = await prisma.eventSignup.findMany({
      where: { eventId, status: 'CONFIRMED', user: members },
      select: { userId: true }
    });
    return going.map((s) => s.userId);
  }
  const users = await prisma.user.findMany({
    where: audience === 'NOT_RSVPED' ? notRepliedWhere(eventId) : members,
    select: { id: true }
  });
  return users.map((u) => u.id);
}

// Members in the audience without the app (no push token), with an address.
//   news  only those who've said yes to emails about nights and club news.
//         Not for people going to the night: that's about their booking.
async function emailRecipients(userIds, { news }) {
  const people = await prisma.user.findMany({
    where: { id: { in: userIds }, ...WRITE_TO_WHERE, ...(news ? { emailNews: true } : {}), pushTokens: { none: {} } },
    select: { id: true, email: true, firstName: true, preferredName: true, instagramHandle: true }
  });
  return people.map((p) => ({ id: p.id, email: p.email, name: p.preferredName || p.firstName || p.instagramHandle }));
}

function emailAction(audience, event) {
  if (!event) return { label: 'Open Manchester Gents', url: getBaseUrl() };
  const url = `${getBaseUrl()}/events/${event.slug}`;
  return { label: audience === 'NOT_RSVPED' ? 'Count me in' : 'See the night', url };
}

// Recent announcements, newest first.
export const GET = v1(
  async () => {
    const announcements = await prisma.announcement.findMany({
      orderBy: { createdAt: 'desc' },
      take: 30,
      include: {
        event: { select: { id: true, title: true } },
        createdBy: { select: { firstName: true, lastName: true, preferredName: true, shareFirstName: true, name: true, instagramHandle: true } }
      }
    });
    return {
      announcements: announcements.map(({ createdBy, ...a }) => ({ ...a, createdBy: createdBy ? getDisplayName(createdBy) : null }))
    };
  },
  { auth: 'admin' }
);

// Post it in the chat they'll see it in (the community chat for everyone, the
// event chat for those going; members who haven't RSVPed get the push only),
// then push to the audience. `note`: set when the post was made but the
// pushes or emails didn't go out.
export const POST = v1(
  async ({ request, user }) => {
    const data = schema.parse(await request.json());
    const event = data.eventId ? await prisma.event.findUnique({ where: { id: data.eventId }, select: { id: true, slug: true, title: true, startTime: true, location: true } }) : null;
    if (data.eventId && !event) throw new ApiError('Event not found.', 404);

    const userIds = await audienceIds(data.audience, event?.id);

    // The record and the chat post come first: once they're written the
    // announcement has been made, so a push or email that fails afterwards is
    // reported as a note, not an error (a retry would push everyone twice).
    const announcement = await prisma.announcement.create({
      data: {
        title: data.title,
        body: data.body,
        eventId: event?.id || null,
        audience: data.audience,
        createdById: user.id,
        recipients: userIds.length
      }
    });

    const roomId =
      data.audience === 'ALL'
        ? (
            await prisma.chatRoom.upsert({
              where: { id: COMMUNITY_ROOM_ID },
              update: {},
              create: { id: COMMUNITY_ROOM_ID, kind: 'COMMUNITY' }
            })
          ).id
        : data.audience === 'GOING'
          ? (
              await prisma.chatRoom.upsert({
                where: { eventId: event.id },
                update: {},
                create: { id: `evt_${event.id}`, kind: 'EVENT', eventId: event.id }
              })
            ).id
          : null;
    let chatMessageId = null;
    if (roomId) {
      const message = await prisma.chatMessage.create({
        data: {
          roomId,
          userId: user.id,
          kind: 'ANNOUNCEMENT',
          body: `${data.title}\n${data.body}${event && data.audience === 'ALL' ? `\nAbout: ${event.title}` : ''}`
        }
      });
      chatMessageId = message.id;
      await prisma.chatRoom.update({ where: { id: roomId }, data: { lastMessageAt: message.createdAt } });
    }

    const notes = [];
    let delivered = 0;
    try {
      delivered = await pushToUsers(userIds, {
        title: `📣 ${data.title}`,
        body: data.body,
        data: event ? { eventId: event.id, path: `/event/${event.id}` } : { roomId: COMMUNITY_ROOM_ID }
      });
    } catch (error) {
      console.error('Announcement push failed', error);
      notes.push('Posted, but the phone notifications didn’t go out.');
    }

    if (chatMessageId) {
      await notifyChat({ type: 'message_created', roomId, messageId: chatMessageId }).catch((e) => console.error('Chat notify failed', e));
    }

    let email = null;
    if (data.email && userIds.length) {
      try {
        const news = data.audience !== 'GOING';
        email = await sendMessageEmails(await emailRecipients(userIds, { news }), {
          news,
          title: data.title,
          body: data.body,
          action: emailAction(data.audience, event),
          night: event ? emailNight(event) : null
        });
      } catch (error) {
        console.error('Announcement emails failed', error);
        notes.push('Posted, but the emails didn’t go out.');
      }
    }
    return { announcement, recipients: userIds.length, delivered, email, ...(notes.length ? { note: notes.join(' ') } : {}) };
  },
  { auth: 'admin' }
);
