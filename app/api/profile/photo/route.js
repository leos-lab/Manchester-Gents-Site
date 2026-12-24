import { getRequestUser } from '@/lib/requestUser';
import { uploadMemberPhoto, memberPhotoFileUrl } from '@/lib/pinstripeMedia';
import { toPinstripeRef } from '@/lib/memberPhotoRef';
import { referencePhotoFrom } from '@/lib/referencePhoto';
import { isRateLimited, tooManyRequests } from '@/lib/rateLimit';
import { EMAIL_UNVERIFIED, EMAIL_UNVERIFIED_MESSAGE } from '@/lib/emailCheck';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Private reference photo upload (registration and profile editing). Stored in
// Pinstripe as a "private" member photo: on the home server's disk only.
// Returns a "pinstripe:<id>" reference to save on the User, plus a short-lived
// preview URL for the form.
export async function POST(request) {
  if (await isRateLimited(request, 'RL_UPLOAD')) return tooManyRequests();
  try {
    const user = await getRequestUser(request); // website session or app token
    // Signing up needs a photo before there's an account; once there is one,
    // its email comes first.
    if (user && !user.emailVerified) {
      return Response.json({ error: EMAIL_UNVERIFIED_MESSAGE, code: EMAIL_UNVERIFIED }, { status: 403 });
    }
    const { file, form, error } = await referencePhotoFrom(request);
    if (error) return Response.json({ error }, { status: 400 });

    // Signed-in members upload under their own id; sign-up uploads are parked
    // under "registration" and moved to the new member when the account is created.
    const memberRef = user?.id || 'registration';
    const photo = await uploadMemberPhoto(memberRef, 'private', {
      buffer: Buffer.from(await file.arrayBuffer()),
      filename: file.name || 'photo.png',
      mimeType: file.type
    });

    return Response.json(
      {
        url: toPinstripeRef(photo.id),
        previewUrl: memberPhotoFileUrl(photo.id, 'display', 30 * 60),
        variant: form.get('variant') || 'original'
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Profile photo upload error:', error);
    return Response.json({ error: error.status === 503 ? error.message : 'Unable to upload image.' }, { status: 500 });
  }
}
