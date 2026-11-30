import prisma from './prisma';
import { signChatToken, verifyChatToken } from './chatToken';

const SESSION_VERSION_KEY = 'sessionVersion';
const DEFAULT_SESSION_VERSION = '1';

export async function getSessionVersion() {
  const setting = await prisma.globalSetting.findUnique({
    where: { key: SESSION_VERSION_KEY }
  });
  return setting?.value || DEFAULT_SESSION_VERSION;
}

// One member only, e.g. after a password reset: their website and app sign-ins
// (and chat connections) elsewhere stop working.
export async function bumpUserSessionVersion(userId) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: { sessionVersion: { increment: 1 } },
    select: { sessionVersion: true }
  });
  return user.sessionVersion;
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
  return newVersion;
}
