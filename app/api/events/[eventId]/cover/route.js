import { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { isLockedGalleryPhoto } from '@/lib/heldPhotos';
import { z } from 'zod';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// coverFocus: the point the wide (16:9) crop centres on, as percentages, plus
// an optional mobile point for tall (phone) crops (see lib/covers.js).
const pointSchema = z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) });
const focusSchema = pointSchema.extend({ mobile: pointSchema.nullable().optional() });
const coverSchema = z.object({
  coverImageUrl: z.string().url().nullable(),
  coverFocus: focusSchema.nullable().optional()
});

// { x, y } plus mobile only when it was given.
function cleanFocus({ x, y, mobile }) {
  return mobile ? { x, y, mobile: { x: mobile.x, y: mobile.y } } : { x, y };
}

export async function PATCH(request, props) {
  const params = await props.params;
  const session = await requireAuth('ADMIN');
  if (!session.user) {
    return session;
  }

  try {
    const body = await request.json();
    const { coverImageUrl, coverFocus } = coverSchema.parse(body);
    if (await isLockedGalleryPhoto(coverImageUrl)) return Response.json({ error: 'That photo can’t be used. Choose another.' }, { status: 409 });
    const event = await prisma.event.update({
      where: { id: params.eventId },
      // A new cover without a focus point is centred.
      data: {
        coverImageUrl,
        coverFocus: coverImageUrl && coverFocus ? cleanFocus(coverFocus) : Prisma.DbNull
      },
      select: { id: true, coverImageUrl: true, coverFocus: true }
    });

    return Response.json({ event });
  } catch (error) {
    if (error?.name === 'ZodError') {
      return Response.json({ error: 'A valid cover image URL or null is required.' }, { status: 400 });
    }
    console.error('Update event cover error:', error);
    return Response.json({ error: 'Unable to update event cover.' }, { status: 500 });
  }
}
