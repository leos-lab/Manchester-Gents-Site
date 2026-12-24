import { getRequestUser } from '@/lib/requestUser';
import { previewPhoto } from '@/lib/pinstripeMedia';
import { referencePhotoFrom } from '@/lib/referencePhoto';
import { isRateLimited, tooManyRequests } from '@/lib/rateLimit';
import { EMAIL_UNVERIFIED, EMAIL_UNVERIFIED_MESSAGE } from '@/lib/emailCheck';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// The chosen photo as a JPEG, for the cropper when the browser can't draw the
// file itself (an iPhone's HEIC in Chrome). Nothing is stored: the photo is
// uploaded when the crop is saved. Counted apart from the uploads, or adding
// both sign-up photos would use up the minute's five.
export async function POST(request) {
  if (await isRateLimited(request, 'RL_UPLOAD', 'preview')) return tooManyRequests();
  const user = await getRequestUser(request);
  if (user && !user.emailVerified) {
    return Response.json({ error: EMAIL_UNVERIFIED_MESSAGE, code: EMAIL_UNVERIFIED }, { status: 403 });
  }
  const { file, error } = await referencePhotoFrom(request);
  if (error) return Response.json({ error }, { status: 400 });
  try {
    return new Response(await previewPhoto(file), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
    });
  } catch (err) {
    if (err.status === 400) return Response.json({ error: err.message }, { status: 400 });
    console.error('Photo preview failed', err?.message || err);
    return Response.json({ error: 'We couldn’t open that photo. Try again, or use a JPG.' }, { status: 502 });
  }
}
