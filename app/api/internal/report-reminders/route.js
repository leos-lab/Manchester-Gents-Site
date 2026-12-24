import { isMaintenanceSwitchOn } from '@/lib/health';
import { secretMatches } from '@/lib/linkPreview';
import { remindAboutReports } from '@/lib/reportReminders';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

// The chat server asks every few minutes whether an open report needs a
// reminder (lib/reportReminders.js). Private: with the secret the two already
// share ("Authorization: Bearer <LINK_PREVIEW_SECRET>").
//   POST  ->  { ok: true, reminded: 0 }
export async function POST(request) {
  const secret = process.env.LINK_PREVIEW_SECRET;
  if (!secret) return reply({ error: 'Report reminders aren’t set up.' }, 503);
  if (!secretMatches(request.headers.get('authorization'), secret)) return reply({ error: 'Not allowed.' }, 401);
  if (isMaintenanceSwitchOn()) return reply({ error: 'Down for maintenance.' }, 503);
  try {
    return reply({ ok: true, reminded: await remindAboutReports() });
  } catch (error) {
    console.error('Report reminders failed', error?.code || error?.name || error);
    return reply({ error: 'Something went wrong.' }, 500);
  }
}
