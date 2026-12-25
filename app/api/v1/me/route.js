import { keepHeldPhotos } from '@/lib/heldPhotos';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { isNewMember } from '@/lib/whatsNew';
import { agreedToGuidelines, agreeing, guidelinesDue } from '@/lib/guidelinesVersion';
import { notifyChat } from '@/lib/chatNotify';
import { v1, ApiError } from '@/lib/apiV1';
import { verifyPassword } from '@/lib/password';
import { deleteAllMemberPhotos } from '@/lib/pinstripeMedia';
import { PUBLIC_MEMBER_SELECT, toPublicMember, eventsAttendedWhere } from '@/lib/publicProfile';
import { getDisplayName } from '@/lib/displayName';
import { photoSrc } from '@/lib/memberPhotoRef';
import { refreshedAppToken } from '@/lib/appToken';
import { appAbout } from '@/lib/analytics/appAbout';
import { noteOldSignIn } from '@/lib/analytics/signIns';
import { generateFallbackHandle, isFallbackHandle } from '@/lib/instagramHandle';
import { assertProfilePhotos, deleteReplacedPhotos, PhotoRefError } from '@/lib/memberPhotoClaims';
import { isRateLimited, tooManyRequests } from '@/lib/rateLimit';
import { bumpUserSessionVersion } from '@/lib/sessionVersion';
import { readReceiptsUpdate } from '@/lib/readReceiptsUpdate';
import { isExistingMember, isLinkSent } from '@/lib/emailVerification';
import { forgetMemberPreviews } from '@/lib/linkPreview';
import { paymentsEnded } from '@/lib/support/service';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Photo preferences (the profile page's toggles; admins see them on the
// member list and attendee pages).
const PHOTO_CONSENT_KEYS = ['generalPhotoConsent', 'groupFaceConsent', 'otherFaceConsent', 'taggingConsent'];
const PHOTO_CONSENT_SELECT = Object.fromEntries(PHOTO_CONSENT_KEYS.map((key) => [key, true]));

async function loadMe(userId) {
  const [user, eventsAttended] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        ...PUBLIC_MEMBER_SELECT,
        email: true,
        emailVerifiedAt: true,
        welcomeEmailSentAt: true,
        phoneNumber: true,
        preferredContactMethod: true,
        profilePhotoUrl: true,
        termsAgreed: true,
        termsSignedAt: true,
        guidelinesVersion: true,
        guidelinesAgreedAt: true,
        guidelinesLaterAt: true,
        photoNoticeAgreedAt: true,
        avatarPromptDoneAt: true,
        whatsNewSeenAt: true,
        ageConfirmedAt: true,
        emailNews: true,
        readReceipts: true,
        readReceiptsNoteSeenAt: true,
        ...PHOTO_CONSENT_SELECT,
        consentUpdatedAt: true
      }
    }),
    prisma.eventSignup.count({ where: eventsAttendedWhere(userId) })
  ]);
  if (!user) throw new ApiError('Account not found.', 404);
  return {
    ...toPublicMember(user, { eventsAttended }),
    email: user.email,
    // False until they confirm it (POST /api/email/resend, /api/email/change).
    emailVerified: Boolean(user.emailVerifiedAt),
    // Only until then: false if no link has gone to this address, and whether
    // they were a member before (so "Check your email" can say so).
    ...(user.emailVerifiedAt ? {} : { emailLinkSent: await isLinkSent({ id: userId, email: user.email }), existingMember: isExistingMember(user) }),
    firstName: user.firstName,
    lastName: user.lastName,
    preferredName: user.preferredName,
    shareFirstName: user.shareFirstName,
    phoneNumber: user.phoneNumber,
    preferredContactMethod: user.preferredContactMethod,
    // Private: only this member and admins can load it (send the app token).
    referencePhotoUrl: photoSrc(user.profilePhotoUrl, 'medium'),
    // The community guidelines: whether they've agreed to them as they are now,
    // the first time they ever did, and when they agreed to the latest version.
    termsAgreed: agreedToGuidelines(user),
    termsSignedAt: user.termsSignedAt,
    guidelinesAgreedAt: user.guidelinesAgreedAt,
    // True: they've changed since, and it's time to ask (PATCH { acceptTerms:
    // true }, or { guidelinesLater: true } for "Not now").
    guidelinesDue: guidelinesDue(user),
    photoNoticeAgreedAt: user.photoNoticeAgreedAt,
    avatarPromptDoneAt: user.avatarPromptDoneAt,
    // Null: the "what's new" story is still to come (GET /api/v1/me/whats-new).
    whatsNewSeenAt: user.whatsNewSeenAt,
    // Joined on this site: that story is a welcome instead.
    newMember: isNewMember(user),
    // False: a member from the old site, still to say they're 18 or over
    // (PATCH { ageConfirmed: true }).
    ageConfirmed: Boolean(user.ageConfirmedAt),
    // Emails about nights and club news (PATCH { emailNews }).
    emailNews: user.emailNews,
    // Chat read receipts (PATCH { readReceipts }), and whether the one-time
    // note about them has been seen (PATCH { readReceiptsNoteSeen: true }).
    readReceipts: user.readReceipts,
    readReceiptsNoteSeen: Boolean(user.readReceiptsNoteSeenAt),
    // How they'd like to appear in event photos (null = not answered yet).
    photoConsents: Object.fromEntries(PHOTO_CONSENT_KEYS.map((key) => [key, user[key] ?? null])),
    consentUpdatedAt: user.consentUpdatedAt
  };
}

// `refreshedToken` (app only): a new app token once the one in use is over 30
// days old; the app stores it in place of the old one.
export const GET = v1(async ({ request, user }) => {
  const me = await loadMe(user.id);
  if (user.via === 'app' && !user.signInNoted) {
    noteOldSignIn({ id: user.signInId, userId: user.id, app: appAbout(request.headers), issuedAt: user.tokenIssuedAt });
  }
  const refreshedToken = refreshedAppToken(user);
  return refreshedToken ? { me, refreshedToken } : { me };
});

const optional = (schema) =>
  z
    .union([schema, z.literal(''), z.null()])
    .transform((v) => v || null)
    .optional();

// Everything the website's profile page can change, plus the bio and handle.
const updateSchema = z.object({
  emailNews: z.boolean().optional(),
  bio: z.string().trim().max(300).nullable().optional(),
  firstName: z.string().trim().min(1, 'Please provide your first name.').max(60).optional(),
  lastName: z.string().trim().min(1, 'Please provide your last name.').max(60).optional(),
  preferredName: optional(z.string().trim().min(1).max(60)),
  shareFirstName: z.boolean().optional(),
  phoneNumber: optional(z.string().trim().min(7, 'Please provide at least 7 digits.').max(30)),
  // Same limit as the website's profile and sign-up forms (lib/validators.js).
  preferredContactMethod: optional(z.string().trim().min(3, 'Please let us know how to reach you.').max(200)),
  // '' or null clears it (stored as a noinsta_ stand-in: see lib/instagramHandle.js).
  instagramHandle: z
    .union([
      z.literal(''),
      z.null(),
      z
        .string()
        .trim()
        .transform((v) => v.replace(/^@/, '').toLowerCase())
        .pipe(z.union([z.literal(''), z.string().regex(/^[a-z0-9_.]{2,30}$/, 'That doesn’t look like an Instagram username.')]))
    ])
    .transform((v) => v || null)
    .optional(),
  // A "pinstripe:<id>" ref from POST /api/profile/photo.
  referencePhoto: z.string().min(1).optional(),
  // They agree to the community guidelines as they are now, or "Not now".
  acceptTerms: z.literal(true).optional(),
  guidelinesLater: z.literal(true).optional(),
  photoNoticeAgreed: z.literal(true).optional(),
  // They've been asked for a public avatar, and seen (or skipped) the "what's
  // new" story. Each once, on the website or in the app.
  avatarPromptDone: z.literal(true).optional(),
  whatsNewSeen: z.literal(true).optional(),
  // "I'm 18 or over", from a member from the old site, or "I'm under 18", which
  // blocks their account.
  ageConfirmed: z.literal(true).optional(),
  under18: z.literal(true).optional(),
  // Chat read receipts on or off, and the one-time note about them is done.
  readReceipts: z.boolean().optional(),
  readReceiptsNoteSeen: z.literal(true).optional(),
  generalPhotoConsent: z.boolean().optional(),
  groupFaceConsent: z.boolean().optional(),
  otherFaceConsent: z.boolean().optional(),
  taggingConsent: z.boolean().optional()
});

export const PATCH = v1(async ({ request, user }) => {
  const { acceptTerms, guidelinesLater, photoNoticeAgreed, avatarPromptDone, whatsNewSeen, ageConfirmed, under18, referencePhoto, readReceipts, readReceiptsNoteSeen, ...data } = updateSchema.parse(
    await request.json()
  );
  const current = await prisma.user.findUnique({ where: { id: user.id } });
  // Their own stand-in sent back unchanged (older app builds showed it).
  if (data.instagramHandle && data.instagramHandle === current.instagramHandle) delete data.instagramHandle;
  if (data.instagramHandle) {
    if (isFallbackHandle(data.instagramHandle)) throw new ApiError('That doesn’t look like an Instagram username.');
    const taken = await prisma.user.findFirst({
      where: { instagramHandle: data.instagramHandle, NOT: { id: user.id } },
      select: { id: true }
    });
    if (taken) throw new ApiError('That Instagram handle is already linked to another member.', 409);
  } else if (data.instagramHandle === null) {
    // Cleared: keep their stand-in if they already have one.
    data.instagramHandle = isFallbackHandle(current.instagramHandle)
      ? current.instagramHandle
      : await generateFallbackHandle(data.firstName ?? current.firstName, data.lastName ?? current.lastName, async (candidate) =>
          Boolean(await prisma.user.findUnique({ where: { instagramHandle: candidate }, select: { id: true } }))
        );
  }
  const next = { ...current, ...data };
  // Only when they're changing it: some members' rows are already like this, and
  // the rest of what's saved here mustn't fail for them.
  if (('shareFirstName' in data || 'preferredName' in data) && next.shareFirstName === false && !next.preferredName) {
    throw new ApiError('Please provide a preferred name if you do not want your first name displayed.');
  }
  const now = new Date();
  const update = {
    ...data,
    name: getDisplayName(next),
    fullName: [next.firstName, next.lastName].filter(Boolean).join(' ') || null
  };
  if (acceptTerms) Object.assign(update, agreeing(current, now));
  else if (guidelinesLater) update.guidelinesLaterAt = now;
  if (PHOTO_CONSENT_KEYS.some((key) => key in data)) update.consentUpdatedAt = now;
  if (photoNoticeAgreed) update.photoNoticeAgreedAt = now;
  if (avatarPromptDone) update.avatarPromptDoneAt = now;
  if (whatsNewSeen && !current.whatsNewSeenAt) update.whatsNewSeenAt = now;
  const receipts = readReceiptsUpdate(current, { readReceipts, readReceiptsNoteSeen }, now);
  Object.assign(update, receipts);

  const previousPhotos = [current.profilePhotoUrl, current.profilePhotoOriginalUrl];
  const nextPhotos = referencePhoto ? [referencePhoto, referencePhoto] : previousPhotos;
  if (referencePhoto) {
    await assertProfilePhotos(nextPhotos, previousPhotos, user.id).catch((error) => {
      if (error instanceof PhotoRefError) throw new ApiError(error.message);
      throw error;
    });
    update.profilePhotoUrl = referencePhoto;
    update.profilePhotoOriginalUrl = referencePhoto;
  }

  await prisma.user.update({ where: { id: user.id }, data: update });
  // The date is the first time they said so, on the website or in the app, even
  // if both say so at once.
  if (ageConfirmed && !under18) await prisma.user.updateMany({ where: { id: user.id, ageConfirmedAt: null }, data: { ageConfirmedAt: now } });
  // Signed out everywhere, this phone or browser too, and signing in is refused
  // from now on (lib/adultsOnly.js).
  if (under18) {
    await prisma.user.updateMany({ where: { id: user.id, under18At: null }, data: { under18At: now } });
    await bumpUserSessionVersion(user.id);
  }
  if (referencePhoto) await deleteReplacedPhotos(previousPhotos, nextPhotos);
  // Open chats apply the change live (and the member's other devices update).
  if (Object.keys(receipts).length) await notifyChat({ type: 'user_changed', userId: user.id }).catch(() => {});
  return { me: await loadMe(user.id) };
});

// Not thrown: v1 replaces the words of a 503.
const tryAgain = (error) => Response.json({ error }, { status: 503, headers: { 'Cache-Control': 'no-store' } });

// In-app account deletion (required by the App Store). Signups, chat
// memberships, push tokens and blocks cascade; chat messages stay but show
// no author. Any payments to the club end first, then their photos (avatar +
// private reference photo) are removed from Pinstripe.
export const DELETE = v1(async ({ request, user }) => {
  if (await isRateLimited(request, 'RL_LOGIN', user.id)) return tooManyRequests();
  const { password } = (await request.json().catch(() => ({}))) || {};
  const account = await prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
  if (!account || !password || !(await verifyPassword(password, account.passwordHash))) {
    throw new ApiError('Enter your password to delete your account.', 403);
  }
  // The club always keeps at least one admin.
  if (user.role === 'ADMIN' && (await prisma.user.count({ where: { role: 'ADMIN' } })) <= 1) {
    throw new ApiError('You’re the only admin. Make someone else an admin before you delete your account.', 409);
  }
  // Nobody may go on paying after they've left: if that can't be confirmed,
  // nothing is deleted.
  if (!(await paymentsEnded(user.id))) return tryAgain('Couldn’t delete your account just now. Please try again.');
  try {
    await keepHeldPhotos(user.id);
    await deleteAllMemberPhotos(user.id);
  } catch (error) {
    console.error('Deleting member photos failed', error);
    return tryAgain('Couldn’t delete your photos just now, so your account is still here. Trying again is all that’s needed.');
  }
  await prisma.user.delete({ where: { id: user.id } });
  // Link cards for their page in chats go now, not when the link is next posted.
  await forgetMemberPreviews(user.id).catch((error) => console.error('Forgetting member link previews failed', error?.code || error?.name));
  // Their open chat connections close (the chat server finds no such member).
  await notifyChat({ type: 'user_changed', userId: user.id }).catch(() => {});
  return { deleted: true };
});
