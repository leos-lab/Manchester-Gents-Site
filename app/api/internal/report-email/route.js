import prisma from '@/lib/prisma';
import { secretMatches } from '@/lib/linkPreview';
import { REPORTED, isUnder18, splitReason } from '@/lib/reportReasons';
import { emailReport } from '@/lib/reportEmail';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

// The chat server can't send email, so once it has saved a report it asks here
// for the club's email about it. Private: with the secret the two already share
// ("Authorization: Bearer <LINK_PREVIEW_SECRET>").
//   POST { messageId, reporterId }  ->  { ok: true }
// Everything else is read from the saved report, never from the request.
export async function POST(request) {
  const secret = process.env.LINK_PREVIEW_SECRET;
  if (!secret) return reply({ error: 'Report emails aren’t set up.' }, 503);
  if (!secretMatches(request.headers.get('authorization'), secret)) return reply({ error: 'Not allowed.' }, 401);

  const body = await request.json().catch(() => null);
  const messageId = typeof body?.messageId === 'string' ? body.messageId : '';
  const reporterId = typeof body?.reporterId === 'string' ? body.reporterId : '';
  if (!messageId || !reporterId) return reply({ error: 'Which report?' }, 400);

  try {
    const report = await prisma.chatReport.findUnique({
      where: { messageId_reporterId: { messageId, reporterId } },
      select: { reason: true, message: { select: { imageUrl: true } } }
    });
    if (!report) return reply({ error: 'Report not found.' }, 404);
    const photo = Boolean(report.message?.imageUrl);
    const { latest } = splitReason(report.reason);
    await emailReport({
      what: photo ? REPORTED.CHAT_PHOTO : REPORTED.CHAT_MESSAGE,
      reason: latest,
      locked: photo && isUnder18(latest),
      from: reporterId
    });
    return reply({ ok: true });
  } catch (error) {
    console.error('Report email failed', error?.code || error?.name || error);
    return reply({ error: 'Something went wrong.' }, 500);
  }
}
