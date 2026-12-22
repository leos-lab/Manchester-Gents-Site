import prisma from '@/lib/prisma';
import { v1 } from '@/lib/apiV1';
import { PUBLIC_MEMBER_SELECT, toPublicMember } from '@/lib/publicProfile';
import { gentsMetCounts, pastNightsCount } from '@/lib/memberNights';
import { DAY, NEW_WINDOW_DAYS, isNewThisWeek, joinedLabel, sortWall, wallFilter, wallNames, wallNote } from '@/lib/memberWall';
import { REAL_NIGHT } from '@/lib/testNights';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const PAGE = 60;
const MAX_PAGE = 100;
const MAX = 1000; // members read for one wall (the club has a few hundred)

// The members wall, as the website's /members page (app/members/page.js):
//   GET /api/v1/members?filter=everyone|new|met|going&q=&cursor=&limit=60
// Everyone but you (no placeholders), by name (New: newest first). `q` (2+
// characters) searches names and Instagram usernames, as before; `filter=going`
// means going to the next night. `cursor` is opaque: pass back `nextCursor`.
// Public fields only (lib/publicProfile.js), plus per member: met / nightsTogether
// (past nights with you), nightsCount, joined ("November 2026"), newThisWeek
// and note (the line under the name on the website's wall).
// Three database queries: nights shared with you and the next night (together),
// then the members with their night counts.
export const GET = v1(
  async ({ request, user }) => {
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') || '').trim().replace(/^@/, '').slice(0, 60);
    const searching = q.length >= 2;
    const limit = Math.min(MAX_PAGE, Math.max(1, Number.parseInt(url.searchParams.get('limit'), 10) || PAGE));
    const offset = Math.max(0, Number.parseInt(url.searchParams.get('cursor'), 10) || 0);
    let filter = wallFilter(url.searchParams.get('filter') || url.searchParams.get('show'));
    const now = new Date();

    const [met, next] = await Promise.all([
      gentsMetCounts(user.id, { now }),
      // The next real night (test nights never lead: lib/testNights.js).
      prisma.event.findFirst({
        where: { published: true, ...REAL_NIGHT, startTime: { gte: now } },
        orderBy: { startTime: 'asc' },
        select: { id: true, title: true, startTime: true }
      })
    ]);
    if (filter === 'going' && !next) filter = 'everyone';

    const and = [];
    if (searching) {
      and.push({
        OR: [
          { instagramHandle: { contains: q, mode: 'insensitive' } },
          { preferredName: { contains: q, mode: 'insensitive' } },
          { firstName: { contains: q, mode: 'insensitive' } },
          // Surnames are only searchable for members who share them.
          { AND: [{ shareFirstName: true }, { lastName: { contains: q, mode: 'insensitive' } }] }
        ]
      });
    }
    if (filter === 'new') and.push({ createdAt: { gte: new Date(now.getTime() - NEW_WINDOW_DAYS * DAY) } });
    if (filter === 'met') and.push({ id: { in: [...met.keys()] } });
    if (filter === 'going') and.push({ eventsSignedUp: { some: { eventId: next.id, status: 'CONFIRMED' } } });

    const found = await prisma.user.findMany({
      where: { isPlaceholder: false, NOT: { id: user.id }, ...(and.length ? { AND: and } : {}) },
      take: MAX,
      select: { ...PUBLIC_MEMBER_SELECT, _count: { select: pastNightsCount(now) } }
    });
    const nights = new Map(found.map((u) => [u.id, u._count.eventsSignedUp]));
    const everyone = found.map(({ _count, ...u }) => toPublicMember(u));
    // The name under each portrait, each one different (worked out over the
    // whole wall, not just this page); the wall sorts by it.
    const names = wallNames(everyone);
    const all = sortWall(everyone, filter, names);
    const page = all.slice(offset, offset + limit);
    const nextOffset = offset + page.length;

    return {
      members: page.map((member) => {
        const together = met.get(member.id) || 0;
        const nightsCount = nights.get(member.id) || 0;
        return {
          ...member,
          wallName: names.get(member.id) || member.name,
          met: together > 0,
          nightsTogether: together,
          nightsCount,
          joined: joinedLabel(member.memberSince),
          newThisWeek: isNewThisWeek(member.memberSince, now),
          note: wallNote(member, nightsCount, now)
        };
      }),
      filter,
      total: all.length,
      // Everyone in the club, you included (only on the unfiltered wall).
      clubTotal: filter === 'everyone' && !searching ? all.length + 1 : null,
      metCount: met.size,
      nextNight: next ? { id: next.id, title: next.title, startTime: next.startTime } : null,
      nextCursor: nextOffset < all.length ? String(nextOffset) : null
    };
  },
  { cacheSeconds: 60, emailCheck: true }
);
