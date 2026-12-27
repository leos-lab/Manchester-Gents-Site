import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { pushToUsers } from '@/lib/expoPush';
import { londonDateLabel } from '@/lib/adminTime';
import { ACCOUNT_BLOCKED } from '@/lib/under18';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function DELETE(request, props) {
  const params = await props.params;
  const session = await requireAuth('ADMIN');
  if (!session.user) {
    return session;
  }

  const { eventId, userId } = params;
  if (!eventId || !userId) {
    return Response.json({ error: 'Missing event or user.' }, { status: 400 });
  }

  try {
    const existing = await prisma.eventSignup.findFirst({
      where: {
        eventId,
        userId
      }
    });

    if (!existing) {
      return Response.json({ error: 'Attendee not found on this event.' }, { status: 404 });
    }

    await prisma.eventSignup.delete({ where: { id: existing.id } });

    return Response.json({ success: true });
  } catch (error) {
    console.error('Remove attendee error:', error);
    return Response.json({ error: 'Unable to remove attendee.' }, { status: 500 });
  }
}

const statusSchema = z.object({ status: z.enum(['CONFIRMED', 'WAITLISTED', 'CANCELLED']) });

// PATCH { status }: move a gent between going (CONFIRMED), the waiting list
// (WAITLISTED) and "gave his place back" (CANCELLED). Moving someone to going
// tells him straight away (a notification, and the night's chat opens to him).
export async function PATCH(request, props) {
  const params = await props.params;
  const session = await requireAuth('ADMIN');
  if (session instanceof Response) return session;
  const parsed = statusSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Choose going, waiting list or gave his place back.' }, { status: 400 });
  const { status } = parsed.data;

  const signup = await prisma.eventSignup.findUnique({
    where: { eventId_userId: { eventId: params.eventId, userId: params.userId } },
    select: { id: true, status: true, user: { select: { under18At: true } }, event: { select: { id: true, title: true, startTime: true } } }
  });
  if (!signup) return Response.json({ error: 'He isn’t on the guest list for this night.' }, { status: 404 });
  if (status === 'CONFIRMED' && signup.user.under18At) return Response.json({ error: ACCOUNT_BLOCKED }, { status: 409 });
  if (signup.status === status) return Response.json({ ok: true, status });

  await prisma.eventSignup.update({
    where: { id: signup.id },
    // Off the going list means off the door list too.
    data: { status, ...(status === 'CONFIRMED' ? {} : { checkedInAt: null, checkedInById: null }) }
  });

  if (status === 'CONFIRMED') {
    const { event } = signup;
    await pushToUsers([params.userId], {
      title: `You’re going to ${event.title}`,
      body: `A place came up for ${londonDateLabel(event.startTime)}, and it’s yours. See you there.`,
      data: { eventId: event.id, path: `/event/${event.id}` }
    }).catch((error) => console.error('Moved-to-going push failed', error));
  }
  return Response.json({ ok: true, status });
}
