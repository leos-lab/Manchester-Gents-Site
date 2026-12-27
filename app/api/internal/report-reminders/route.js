import { afterReply } from '@/lib/analytics/afterReply';
import { isMaintenanceSwitchOn } from '@/lib/health';
import { secretMatches } from '@/lib/linkPreview';
import { finishHeldPictures } from '@/lib/heldPictures';
import { deleteOldMistakes } from '@/lib/oldMistakes';
import { remindAboutReports } from '@/lib/reportReminders';
import { holdWhatRenews } from '@/lib/support/hold';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

// The chat server asks every few minutes whether an open report needs a
// reminder (lib/reportReminders.js). It's also when a hidden picture that the
// photo service couldn't be told about is tried again, when old records of photos
// locked by mistake are deleted, and when a support payment that couldn't be
// stopped for someone who's blocked is tried again (lib/support/hold.js). Private:
// with the secret the two already share
// ("Authorization: Bearer <LINK_PREVIEW_SECRET>").
//   POST  ->  { ok: true, reminded: 0 }
export async function POST(request) {
  const secret = process.env.LINK_PREVIEW_SECRET;
  if (!secret) return reply({ error: 'Report reminders aren’t set up.' }, 503);
  if (!secretMatches(request.headers.get('authorization'), secret)) return reply({ error: 'Not allowed.' }, 401);
  if (isMaintenanceSwitchOn()) return reply({ error: 'Down for maintenance.' }, 503);
  // After the reply: a slow photo service never holds up a reminder.
  afterReply(() => finishHeldPictures());
  afterReply(() => deleteOldMistakes());
  afterReply(() => holdWhatRenews());
  try {
    return reply({ ok: true, reminded: await remindAboutReports() });
  } catch (error) {
    console.error('Report reminders failed', error?.code || error?.name || error);
    return reply({ error: 'Something went wrong.' }, 500);
  }
}
