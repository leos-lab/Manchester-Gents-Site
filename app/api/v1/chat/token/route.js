import { getRequestUser } from '@/lib/requestUser';
import { getSessionVersion } from '@/lib/sessionVersion';
import { isSignedOut } from '@/lib/signedOut';
import { signChatToken } from '@/lib/chatToken';
import { EMAIL_UNVERIFIED, EMAIL_UNVERIFIED_MESSAGE } from '@/lib/emailCheck';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Short-lived token the website's chat page uses to open the WebSocket.
export async function GET(request) {
  const user = await getRequestUser(request);
  // 401 ends the chat on the page, so only when they really are signed out. A
  // database that didn't answer is a 503: the chat tries again.
  if (!user) {
    if (await isSignedOut(request)) return Response.json({ error: 'Not authenticated.' }, { status: 401 });
    return Response.json({ error: 'Chat isn’t available just now. Try again in a moment.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  if (!user.emailVerified) return Response.json({ error: EMAIL_UNVERIFIED_MESSAGE, code: EMAIL_UNVERIFIED }, { status: 403 });
  const token = signChatToken(
    { sub: user.id, role: user.role, sv: await getSessionVersion(), uv: user.sessionVersion, kind: 'chat' },
    process.env.CHAT_TOKEN_SECRET,
    60 * 60
  );
  return Response.json(
    { token, chatUrl: process.env.CHAT_SERVER_URL || null },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
