import prisma from './prisma';
import { notifyChat } from './chatNotify';
import { stageFromHost } from './stage';
import { signChatToken, verifyChatToken } from './chatToken';
import { endSignIns, forgetSignIns } from './analytics/signIns';
import { guidelinesDue } from './guidelinesVersion';

const SESSION_VERSION_KEY = 'sessionVersion';
const DEFAULT_SESSION_VERSION = '1';

export async function getSessionVersion() {
  const setting = await prisma.globalSetting.findUnique({
    where: { key: SESSION_VERSION_KEY }
  });
  return setting?.value || DEFAULT_SESSION_VERSION;
}

// One query for every signed-in request: the member's own version and role,
// whether they've confirmed their email, seen what's new, said they're 18 or over
// and still have new guidelines to agree to, and the global version. Null if the
// member no longer exists.
export async function getMemberSessionState(userId) {
  if (!userId) return null;
  const rows = await prisma.$queryRaw`
    SELECT u."sessionVersion" AS "userVersion", u.role::text AS role, u."betaApprovedAt" AS "betaApprovedAt",
           u."emailVerifiedAt" AS "emailVerifiedAt", u."whatsNewSeenAt" AS "whatsNewSeenAt",
           u."ageConfirmedAt" AS "ageConfirmedAt",
           u."termsAgreed", u."guidelinesVersion", u."guidelinesLaterAt",
           u."firstName", u."lastName", u."preferredName", u."shareFirstName", u.name, u."instagramHandle", u."profilePhotoUrl",
           (SELECT g.value FROM "GlobalSetting" g WHERE g.key = ${SESSION_VERSION_KEY}) AS "globalVersion"
    FROM "User" u WHERE u.id = ${userId}`;
  const row = rows?.[0];
  if (!row) return null;
  return {
    userVersion: Number(row.userVersion ?? 0),
    role: row.role,
    betaApproved: Boolean(row.betaApprovedAt),
    emailVerified: Boolean(row.emailVerifiedAt),
    whatsNewSeen: Boolean(row.whatsNewSeenAt),
    ageConfirmed: Boolean(row.ageConfirmedAt),
    guidelinesDue: guidelinesDue(row),
    globalVersion: row.globalVersion || DEFAULT_SESSION_VERSION,
    // Names as they are now (the sign-in cookie keeps them as they were).
    profile: {
      firstName: row.firstName ?? null,
      lastName: row.lastName ?? null,
      preferredName: row.preferredName ?? null,
      shareFirstName: row.shareFirstName ?? true,
      name: row.name ?? null,
      instagramHandle: row.instagramHandle ?? null,
      profilePhotoUrl: row.profilePhotoUrl ?? null
    }
  };
}

// On the test copies (dev, UAT) only beta testers and admins may use the app
// API with a token: those databases hold the real member table.
export function appTokenAllowed(state) {
  if (!state) return false;
  if (state.role === 'ADMIN' || state.betaApproved) return true;
  return siteStage() === 'prod';
}

// What a member still has to see over the website (components/story/WhatsNew.js):
// 'story', the "what's new" story, which also asks a member from the old site
// whether they're 18 or over, and anyone who agreed to earlier community
// guidelines about the new ones; 'age', the first of those questions (and the
// second, if that's due too), for one who saw the story before it asked;
// 'guidelines', the second alone; or null. The story shows other members, so on
// dev and UAT it's only for beta testers. The app's is whatsNewStep, in
// mobile/src/lib/story.js.
export function storyDue(state) {
  if (!state?.emailVerified || !appTokenAllowed(state)) return null;
  if (!state.whatsNewSeen) return 'story';
  if (!state.ageConfirmed) return 'age';
  return state.guidelinesDue ? 'guidelines' : null;
}

function siteStage() {
  try {
    return stageFromHost(new URL(process.env.NEXTAUTH_URL || '').host);
  } catch {
    return 'dev';
  }
}

// One member only, e.g. after a password reset: their website and app sign-ins
// (and chat connections) elsewhere stop working, and their phones and browsers
// stop getting chat pushes (the app registers its push token again when it
// next signs in, and the website its browser subscription).
// `keepPushToken`: the phone that made the change stays signed in, so its push
// token stays too (only if it's this member's). `keepSignInId`: likewise, the
// sign-in that made the change isn't noted as ended.
export async function bumpUserSessionVersion(userId, { keepPushToken, keepSignInId } = {}) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: { sessionVersion: { increment: 1 } },
    select: { sessionVersion: true }
  });
  // Straight away, so signing in again during the rest isn't noted as ended.
  await endSignIns({ userId, keepId: keepSignInId });
  await prisma.pushToken
    .deleteMany({ where: { userId, ...(keepPushToken ? { token: { not: keepPushToken } } : {}) } })
    .catch((error) => console.error('Session version: push tokens not removed', error?.code || error?.name));
  // Browsers too: each subscribes again when the member next signs in there.
  await prisma.webPushSubscription
    .deleteMany({ where: { userId } })
    .catch((error) => console.error('Session version: browser subscriptions not removed', error?.code || error?.name));
  // Open chat connections for this member close too.
  await notifyChat({ type: 'user_changed', userId }).catch(() => {});
  return user.sessionVersion;
}

// For an account that's no longer that person's (made a placeholder, or claimed
// by someone new): signed out as above, the links they were emailed stop
// working too, and when and how they signed in is forgotten.
export async function signOutForGood(userId) {
  await bumpUserSessionVersion(userId);
  await prisma.passwordResetToken.deleteMany({ where: { userId } });
  await prisma.emailVerificationToken.deleteMany({ where: { userId } });
  await forgetSignIns(userId);
}

// After a member changes their own password on the website, their other
// sign-ins end (bumpUserSessionVersion) but the browser they're using should
// stay signed in. The password route hands that browser this short-lived proof;
// it passes it to NextAuth's session update, and the jwt callback (lib/auth.js)
// moves its token to the new version. A copied old cookie can't do this
// without the proof.
const REFRESH_KIND = 'session-refresh';

export function signSessionRefresh(userId, userSessionVersion) {
  return signChatToken({ sub: userId, uv: userSessionVersion, kind: REFRESH_KIND }, process.env.NEXTAUTH_SECRET, 300);
}

// The new version for this member, or null if the proof isn't valid for them.
export function verifySessionRefresh(proof, userId) {
  if (!process.env.NEXTAUTH_SECRET || !userId) return null;
  const claims = verifyChatToken(proof, process.env.NEXTAUTH_SECRET);
  if (!claims || claims.kind !== REFRESH_KIND || claims.sub !== userId || typeof claims.uv !== 'number') return null;
  return claims.uv;
}

// Everyone (Admin → Security → log everyone out).
export async function bumpSessionVersion() {
  const newVersion = Date.now().toString();
  await prisma.globalSetting.upsert({
    where: { key: SESSION_VERSION_KEY },
    update: { value: newVersion },
    create: { key: SESSION_VERSION_KEY, value: newVersion }
  });
  await endSignIns({}); // straight away, as above
  // Every phone and browser is signed out, so none should keep getting chat pushes.
  await prisma.pushToken.deleteMany({}).catch((error) => console.error('Session version: push tokens not removed', error?.code || error?.name));
  await prisma.webPushSubscription
    .deleteMany({})
    .catch((error) => console.error('Session version: browser subscriptions not removed', error?.code || error?.name));
  await notifyChat({ type: 'session_version_changed' }).catch(() => {});
  return newVersion;
}
