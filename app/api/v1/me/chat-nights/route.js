import prisma from '@/lib/prisma';
import { v1 } from '@/lib/apiV1';
import { coversForEvents } from '@/lib/covers';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The web chat's extras for its night rooms (read-only): each night's cover
// (lib/covers.js), start time and venue for the "Tonight" banner, and how many
// gents are going. ?ids=<eventId>,<eventId>… (published nights only, up to 60).
// Returns { nights: { [eventId]: { title, slug, startTime, location, going, cover } } }.
export const GET = v1(async ({ request }) => {
  const ids = [
    ...new Set(
      (new URL(request.url).searchParams.get('ids') || '')
        .split(',')
        .map((id) => id.trim())
        .filter((id) => /^[A-Za-z0-9_-]{1,64}$/.test(id))
    )
  ].slice(0, 60);
  if (!ids.length) return { nights: {} };

  const events = await prisma.event.findMany({
    where: { id: { in: ids }, published: true },
    select: {
      id: true,
      slug: true,
      title: true,
      location: true,
      startTime: true,
      coverImageUrl: true,
      coverFocus: true,
      featuredPhotoIds: true,
      _count: { select: { attendees: { where: { status: 'CONFIRMED' } } } }
    }
  });
  const covers = await coversForEvents(events, { prisma });
  const nights = Object.fromEntries(
    events.map((event) => [
      event.id,
      {
        title: event.title,
        slug: event.slug,
        startTime: event.startTime,
        location: event.location,
        going: event._count.attendees,
        cover: covers.get(event.id) || null
      }
    ])
  );
  return { nights };
});
