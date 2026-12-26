import { z } from 'zod';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const schema = z.object({ action: z.literal('reported'), reference: z.string().trim().min(2).max(200) });

// POST { action: "reported", reference }: a locked photo has been reported to
// the authorities, with the reference they gave. It stays locked and kept.
export async function POST(request, props) {
  const params = await props.params;
  const session = await requireAuth('ADMIN');
  if (session instanceof Response) return session;
  const body = schema.safeParse(await request.json().catch(() => ({})));
  if (!body.success) return Response.json({ error: 'Add the reference number you were given.' }, { status: 400 });

  const held = await prisma.heldPhoto.findUnique({ where: { id: params.id }, select: { id: true, imageUrl: true, lockedAt: true } });
  if (!held?.lockedAt) return Response.json({ error: 'That photo wasn’t found.' }, { status: 404 });
  const now = new Date();
  await prisma.$transaction([
    prisma.heldPhoto.update({ where: { id: held.id }, data: { reportedAt: now, reportedById: session.user.id, reference: body.data.reference } }),
    prisma.chatReport.updateMany({ where: { status: 'OPEN', message: { imageUrl: held.imageUrl } }, data: { status: 'ACTIONED', resolvedAt: now } }),
    prisma.contentReport.updateMany({ where: { status: 'OPEN', heldPhotoId: held.id }, data: { status: 'ACTIONED', resolvedAt: now } })
  ]);
  return Response.json({ ok: true });
}
