import prisma from '@/lib/prisma';
import { hashPassword } from '@/lib/password';
import { registerSchema } from '@/lib/validators';
import { getDisplayName } from '@/lib/displayName';
import { sendMakeWebhook, buildMemberSignupPayload } from '@/lib/makeWebhook';
import { sendEmailConfirmation } from '@/lib/emailVerification';
import { findMemberByEmail } from '@/lib/memberEmail';
import { notifyAdmins } from '@/lib/adminAlerts';
import { assertRegistrationPhotos, claimRegistrationPhotos, PhotoRefError } from '@/lib/memberPhotoClaims';
import { pinstripeRefId } from '@/lib/memberPhotoRef';
import { avatarFromPhoto } from '@/lib/memberAvatar';
import { deleteMemberPhoto } from '@/lib/pinstripeMedia';
import { requestHost, stageFromHost } from '@/lib/stage';
import { isRateLimited, tooManyRequests } from '@/lib/rateLimit';
import { generateFallbackHandle } from '@/lib/instagramHandle';
import { registerValidationError } from '@/lib/registerErrors';
import { GUIDELINES_VERSION } from '@/lib/guidelinesVersion';
import { signOutForGood } from '@/lib/sessionVersion';
import { dropCustomer } from '@/lib/support/service';
import { claimInvitation } from '@/lib/testers';
import { saveWebJoin } from '@/lib/analytics/visits';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function normaliseHandle(handle) {
  return handle?.trim().replace(/^@/, '').toLowerCase() || '';
}

const handleTaken = async (candidate) => Boolean(await prisma.user.findUnique({ where: { instagramHandle: candidate }, select: { id: true } }));

export async function POST(request) {
  if (await isRateLimited(request, 'RL_SIGNUP')) return tooManyRequests();
  try {
    const body = await request.json();
    const data = registerSchema.parse(body);

    const email = data.email.toLowerCase();
    const hasInstagram = data.hasInstagram !== false;
    let handle = normaliseHandle(data.instagramHandle || '');
    if (!hasInstagram) {
      handle = await generateFallbackHandle(data.firstName, data.lastName, handleTaken);
    }
    const preferredContactMethod = data.preferredContactMethod?.trim() || null;

    const existingHandleUser = await prisma.user.findUnique({
      where: { instagramHandle: handle }
    });
    const existingEmailUser = await findMemberByEmail(email);

    if (existingHandleUser && !existingHandleUser.isPlaceholder) {
      return Response.json({ error: 'Instagram username already registered.' }, { status: 409 });
    }

    if (existingEmailUser && existingEmailUser.id !== existingHandleUser?.id) {
      return Response.json({ error: 'Email already registered.' }, { status: 409 });
    }

    const testSite = stageFromHost(requestHost(request.headers)) !== 'prod';
    const fromTestApp = request.headers.get('x-mg-client') === 'app' && testSite;
    const passwordHash = await hashPassword(data.password);
    const consentTimestamp = new Date();

    const fullName = `${data.firstName} ${data.lastName}`.trim();
    const preferredName = data.preferredName ?? null;
    const displayName = getDisplayName({
      firstName: data.firstName,
      lastName: data.lastName,
      preferredName,
      shareFirstName: data.shareFirstName,
      instagramHandle: handle,
      name: data.preferredName
    });

    const avatarUpload = data.avatarChoice === 'upload' ? data.avatarPhotoUrl : null;
    const photoRefs = [data.profilePhotoUrl, data.profilePhotoOriginalUrl, avatarUpload];
    await assertRegistrationPhotos(photoRefs);

    const baseUserData = {
      email,
      instagramHandle: handle,
      firstName: data.firstName,
      lastName: data.lastName,
      preferredName,
      name: displayName,
      fullName,
      shareFirstName: data.shareFirstName,
      phoneNumber: data.phoneNumber ?? null,
      preferredContactMethod,
      profilePhotoUrl: data.profilePhotoUrl ?? null,
      profilePhotoOriginalUrl: data.profilePhotoOriginalUrl ?? null,
      termsConsentCulture: data.termsConsentCulture,
      termsSafeSpace: data.termsSafeSpace,
      termsNoHate: data.termsNoHate,
      termsPrivacy: data.termsPrivacy,
      termsGuidelines: data.termsGuidelines,
      termsAgreed: true,
      termsSignedAt: consentTimestamp,
      guidelinesVersion: GUIDELINES_VERSION,
      guidelinesAgreedAt: consentTimestamp,
      guidelinesLaterAt: null,
      consentUpdatedAt: consentTimestamp,
      photoNoticeAgreedAt: consentTimestamp,
      ageConfirmedAt: consentTimestamp,
      // The same moment, which is how a new member is told from one from the old
      // site (isNewMember in lib/whatsNew.js). In place of a placeholder too,
      // where it's also how the earlier person's Stripe customers are told from
      // theirs (lib/support/messages.js).
      createdAt: consentTimestamp,
      // Until they open the link emailed below (also when claiming a placeholder).
      emailVerifiedAt: null,
      welcomeEmailSentAt: null,
      ...(typeof data.emailNews === 'boolean' ? { emailNews: data.emailNews } : {}),
      // They chose a profile photo (or none) while signing up: the app
      // doesn't ask again.
      avatarPromptDoneAt: data.avatarChoice ? consentTimestamp : null,
      // Theirs is a welcome, also when claiming a placeholder.
      whatsNewSeenAt: null,
      // Nor is what whoever had a placeholder told us theirs.
      under18At: null,
      // On dev and UAT, joining from the test app itself counts as being in
      // the beta (they already have the app), so they're signed straight in.
      // Website sign-ups request access on /get-the-app, unless they were
      // invited by email (below).
      betaApprovedAt: fromTestApp ? consentTimestamp : null,
      passwordHash,
      isPlaceholder: false
    };

    let user;
    let earlierSupport = null;
    if (existingHandleUser?.isPlaceholder) {
      // Before it's theirs, so that nothing of whoever had this account works on it.
      await signOutForGood(existingHandleUser.id);
      // They may also have supported the club. Their Stripe customer shows their
      // card and receipts, so it isn't passed on.
      [earlierSupport, user] = await prisma.$transaction([
        prisma.supporter.findUnique({ where: { userId: existingHandleUser.id } }),
        prisma.user.update({
          where: { id: existingHandleUser.id },
          data: baseUserData,
          select: {
            id: true,
            email: true,
            instagramHandle: true
          }
        }),
        prisma.supporter.deleteMany({ where: { userId: existingHandleUser.id } })
      ]);
    } else {
      user = await prisma.user.create({
        data: baseUserData,
        select: {
          id: true,
          email: true,
          instagramHandle: true
        }
      });
    }

    // For the visit numbers: website sign-ups only. It doesn't wait or throw.
    if (request.headers.get('x-mg-client') !== 'app') await saveWebJoin(request);

    // Invited to test before they'd joined (Admin, Beta testers): straight in.
    if (testSite) await claimInvitation(user).catch((error) => console.error('Claiming a tester invitation failed', error));

    // Move the sign-up photos from the "registration" holding area to this member.
    await claimRegistrationPhotos(photoRefs, user.id).catch((error) => console.error('Claiming registration photos failed', error));

    // Public profile photo, best effort: they can set it later from their profile.
    const avatarSource = data.avatarChoice === 'reference' ? data.profilePhotoUrl : avatarUpload;
    if (avatarSource) {
      // A page from before the crops were square may still be open somewhere.
      const originalId = data.avatarChoice === 'reference' ? pinstripeRefId(data.profilePhotoOriginalUrl) : null;
      await avatarFromPhoto(user.id, pinstripeRefId(avatarSource), { originalId })
        .then(() => avatarUpload && deleteMemberPhoto(pinstripeRefId(avatarUpload)))
        .catch((error) => console.error('Setting the sign-up avatar failed', error));
    }

    await sendMakeWebhook(
      buildMemberSignupPayload({
        memberId: user.id,
        memberSlug: user.instagramHandle || user.id,
        memberName: displayName,
        instagramHandle: user.instagramHandle || null
      })
    );

    await notifyAdmins({
      title: 'New member',
      body: `${displayName}${user.instagramHandle ? ` (@${user.instagramHandle})` : ''} just joined. Check their photo.`,
      path: `/admin/member/${user.id}`
    });

    // "Confirm your email". The welcome email follows once they have. If this
    // fails, "Send it again" is on the screen they see next.
    await sendEmailConfirmation({ ...user, firstName: data.firstName, preferredName }).catch((error) =>
      console.error('Confirmation email failed:', error?.message || error)
    );

    // Payments ended when they became a placeholder, but their customer may still
    // be at Stripe. Last, as it can take a few seconds.
    if (earlierSupport) await dropCustomer(earlierSupport.stripeCustomerId);

    return Response.json({ user }, { status: 201 });
  } catch (error) {
    if (error instanceof PhotoRefError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    // Validation: the first problem, in plain words, and its field.
    if (error?.name === 'ZodError') {
      return Response.json(registerValidationError(error), { status: 400 });
    }
    // Sign-up sent something that isn't JSON.
    if (error instanceof SyntaxError) {
      return Response.json({ error: 'Check your details and try again.' }, { status: 400 });
    }
    console.error('Register error', error);
    return Response.json({ error: 'Unable to create account.' }, { status: 500 });
  }
}
