import { requireAuth } from '@/lib/auth';
import { unblockUnder18 } from '@/lib/under18Block';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// DELETE: unblock a member who said they're under 18 (lib/adultsOnly.js), once
// an admin knows they aren't. They can sign in again, and are asked again.
// { ok: true, notice? }: `notice` is anything the admin should know.
export async function DELETE(request, props) {
  const params = await props.params;
  const session = await requireAuth('ADMIN');
  if (session instanceof Response) return session;
  const done = await unblockUnder18(params.userId);
  if (!done) return Response.json({ error: 'Member not found.' }, { status: 404 });
  return Response.json({ ok: true, ...(done.notice ? { notice: done.notice } : {}) });
}
