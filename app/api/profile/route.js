import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { profileUpdateSchema } from '@/lib/validators';
import { getDisplayName } from '@/lib/displayName';
import { assertProfilePhotos, deleteReplacedPhotos, PhotoRefError } from '@/lib/memberPhotoClaims';
import { friendlyError } from '@/lib/friendlyError';

// What the form's promises are saved as.
const PROMISES = ['termsConsentCulture', 'termsSafeSpace', 'termsNoHate', 'termsPrivacy', 'termsGuidelines'];

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function PATCH(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return Response.json({ error: 'Not authenticated.' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const data = profileUpdateSchema.parse(body);
    const fullName = `${data.firstName} ${data.lastName}`.trim();
    const preferredName = data.preferredName ?? null;
    const displayName = getDisplayName({
      firstName: data.firstName,
      lastName: data.lastName,
      preferredName,
      shareFirstName: data.shareFirstName,
      instagramHandle: session.user.instagramHandle,
      name: session.user.name
    });
    const consentTimestamp = new Date();

    const current = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        profilePhotoUrl: true,
        profilePhotoOriginalUrl: true,
        termsAgreed: true,
        termsSignedAt: true,
        ...Object.fromEntries(PROMISES.map((key) => [key, true]))
      }
    });
    // The form sends the promises with every save, so this isn't agreeing to a
    // new version of the guidelines (PATCH /api/v1/me { acceptTerms: true } is).
    // The first date they agreed is kept.
    const alreadyAgreed = Boolean(current?.termsAgreed && current.termsSignedAt && PROMISES.every((key) => current[key]));
    const previousPhotos = [current?.profilePhotoUrl, current?.profilePhotoOriginalUrl];
    const nextPhotos = [data.profilePhotoUrl ?? null, data.profilePhotoOriginalUrl ?? null];
    await assertProfilePhotos(nextPhotos, previousPhotos, session.user.id);

    await prisma.user.update({
      where: { id: session.user.id },
      data: {
        firstName: data.firstName,
        lastName: data.lastName,
        preferredName,
        name: displayName,
        fullName,
        shareFirstName: data.shareFirstName,
        phoneNumber: data.phoneNumber ?? null,
        preferredContactMethod: data.preferredContactMethod ?? null,
        profilePhotoUrl: data.profilePhotoUrl ?? null,
        profilePhotoOriginalUrl: data.profilePhotoOriginalUrl ?? null,
        termsConsentCulture: data.termsConsentCulture,
        termsSafeSpace: data.termsSafeSpace,
        termsNoHate: data.termsNoHate,
        termsPrivacy: data.termsPrivacy,
        termsGuidelines: data.termsGuidelines,
        termsAgreed: true,
        ...(alreadyAgreed ? {} : { termsSignedAt: current?.termsSignedAt || consentTimestamp, consentUpdatedAt: consentTimestamp })
      }
    });

    await deleteReplacedPhotos(previousPhotos, nextPhotos);

    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof PhotoRefError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    if (error?.name === 'ZodError') {
      return Response.json(
        { error: friendlyError(error.issues?.[0]?.message) },
        { status: 400 }
      );
    }
    console.error('Profile update error:', error);
    return Response.json({ error: 'Unable to update profile.' }, { status: 500 });
  }
}
