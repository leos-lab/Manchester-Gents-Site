import { z } from 'zod';
import { requireAuth } from '@/lib/auth';
import { evenIfTheyLeave } from '@/lib/analytics/afterReply';
import { ApiError } from '@/lib/apiV1';
import { saveReference, undoLock } from '@/lib/undoLock';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const reported = z.object({ reference: z.string().trim().min(2).max(200) });
const mistake = z.object({ because: z.enum(['person', 'reporter']), told: z.string().trim().min(1).max(1000), seen: z.string().min(1).max(200) });

const reply = (error, status) => Response.json({ error }, { status });

// About a locked photo (`locked` in the reports list, lib/heldPhotos.js):
//
// POST { action: "reported", reference }: it has been reported to the
// authorities, with the reference they gave. It's kept, and locked from then on.
//
// POST { action: "mistake", because: "person" | "reporter", told, seen }: it was
// locked by mistake, as the person in it, or whoever reported it, has told the
// club: `told` is what they said. It's put back, and { said } is what happened,
// in words. `seen` is `mistake.seen` from the list the admin was shown. 409 if
// it isn't so any more, or it can't be put back, and never once a reference is
// saved.
export async function POST(request, props) {
  const { id } = await props.params;
  const session = await requireAuth('ADMIN');
  if (session instanceof Response) return session;
  const admin = session.user;
  const sent = (await request.json().catch(() => null)) || {};

  if (sent.action === 'mistake') {
    const body = mistake.safeParse(sent);
    if (!body.success) return reply(sent.told?.length > 1000 ? 'Keep what they told you to 1,000 characters.' : 'Say how you know, and what they told you.', 400);
    try {
      const said = await evenIfTheyLeave(() => undoLock(id, { ...body.data, admin }));
      return Response.json({ ok: true, said });
    } catch (error) {
      if (error instanceof ApiError) return reply(error.message, error.status);
      throw error;
    }
  }

  const body = reported.safeParse(sent.action === 'reported' ? sent : {});
  if (!body.success) return reply('Add the reference number you were given.', 400);
  const saved = await evenIfTheyLeave(() => saveReference(id, body.data.reference, admin));
  return saved ? Response.json({ ok: true }) : reply('That photo wasn’t found.', 404);
}
