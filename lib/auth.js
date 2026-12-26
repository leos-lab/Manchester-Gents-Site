import CredentialsProvider from 'next-auth/providers/credentials';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import prisma from './prisma';
import { tokenSignInId, verifyAppToken } from './appToken';
import { verifyPasswordOrDummy } from './password';
import { getDisplayName } from './displayName';
import { appTokenAllowed, getMemberSessionState, getSessionVersion, storyDue, verifySessionRefresh } from './sessionVersion';
import { normalizeNextAuthUrl } from './canonicalAuthUrl';
import { isRateLimited } from './rateLimit';
import { isSupportOpen } from './support/config';
import { appAbout } from './analytics/appAbout';
import { endSignIn, noteUse, startSignIn } from './analytics/signIns';
import { noteSecurity } from './securityCounts';
import { ADULTS_ONLY } from './adultsOnly';

normalizeNextAuthUrl();

export const authOptions = {
  providers: [
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        identifier: { label: 'Email or Instagram username', type: 'text' },
        password: { label: 'Password', type: 'password' }
      },
      async authorize(credentials, req) {
        if (!credentials?.identifier || !credentials?.password) {
          throw new Error('Missing credentials.');
        }
        const identifier = credentials.identifier.trim().toLowerCase();
        // Same per-IP-and-account limit as the app's sign-in (lib/rateLimit.js).
        // Plus a looser per-IP limit across accounts.
        const limitReq = { headers: new Headers(req?.headers || {}) };
        if ((await isRateLimited(limitReq, 'RL_LOGIN', identifier)) || (await isRateLimited(limitReq, 'RL_LOGIN_IP'))) {
          throw new Error('Too many attempts. Please wait a minute and try again.');
        }
        const user = await prisma.user.findFirst({
          where: {
            OR: [
              { email: identifier },
              { instagramHandle: identifier.replace(/^@/, '') }
            ]
          }
        });
        // One message whatever was wrong, and a password check even for unknown
        // accounts, so sign-in can't be used to find out who's a member.
        const isValid = await verifyPasswordOrDummy(credentials.password, user?.passwordHash);
        if (!user || user.isPlaceholder || !isValid) {
          noteSecurity('sign_in_failed');
          throw new Error('Your email, handle or password isn’t right.');
        }
        // The sign-in form sends them to /adults-only for this one.
        if (user.under18At) throw new Error(ADULTS_ONLY);
        const displayName = getDisplayName(user);
        return {
          id: user.id,
          email: user.email,
          name: displayName,
          role: user.role,
          sessionVersion: user.sessionVersion,
          instagramHandle: user.instagramHandle,
          firstName: user.firstName || null,
          lastName: user.lastName || null,
          preferredName: user.preferredName || null,
          shareFirstName: user.shareFirstName,
          profilePhotoUrl: user.profilePhotoUrl || null,
          photoNoticeAgreedAt: user.photoNoticeAgreedAt
            ? user.photoNoticeAgreedAt.toISOString()
            : null,
          betaApprovedAt: user.betaApprovedAt ? user.betaApprovedAt.toISOString() : null
        };
      }
    })
  ],
  session: {
    strategy: 'jwt'
  },
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      // The global version is only needed when the cookie is first made.
      if (user || !token.sessionVersion) token.sessionVersion = await getSessionVersion();
      if (user) {
        token.role = user.role;
        token.instagramHandle = user.instagramHandle;
        token.id = user.id;
        token.firstName = user.firstName;
        token.lastName = user.lastName;
        token.preferredName = user.preferredName;
        token.shareFirstName = user.shareFirstName;
        token.profilePhotoUrl = user.profilePhotoUrl;
        token.displayName = user.name;
        token.photoNoticeAgreedAt = user.photoNoticeAgreedAt || null;
        token.betaApprovedAt = user.betaApprovedAt || null;
        token.userSessionVersion = user.sessionVersion ?? 0;
        // Only ever set here, never from what the browser sends. Null if it
        // couldn't be noted: they're signed in all the same.
        token.signInId = await startSignIn({ userId: user.id, kind: 'WEB' });
      }
      if (trigger === 'update' && session?.photoNoticeAgreedAt) {
        token.photoNoticeAgreedAt = session.photoNoticeAgreedAt;
      }
      // Changed password on the profile page: keep this browser signed in.
      if (trigger === 'update' && session?.sessionProof) {
        const userSessionVersion = verifySessionRefresh(session.sessionProof, token.id || token.sub);
        if (userSessionVersion !== null) token.userSessionVersion = userSessionVersion;
      }
      return token;
    },
    async session({ session, token }) {
      // One query: signed out after "log everyone out" (global version), or
      // if this member has reset their password since signing in.
      const state = await getMemberSessionState(token.id || token.sub);
      if (!state || token.sessionVersion !== state.globalVersion || state.userVersion !== (token.userSessionVersion ?? 0)) {
        return null;
      }
      const member = { role: state.role, sessionVersion: state.userVersion };
      const sessionVersion = state.globalVersion;
      if (token) {
        // From the database, so making or removing an admin takes effect straight away.
        // Names from the same query, so a change on the profile shows in the
        // nav straight away instead of after the next sign-in.
        const p = state.profile || {};
        session.user.role = member.role || token.role;
        session.user.instagramHandle = p.instagramHandle ?? token.instagramHandle;
        session.user.id = token.id || token.sub;
        // False until they confirm their email (components/EmailCheckGate.js).
        session.user.emailVerified = state.emailVerified;
        session.user.sessionVersion = member.sessionVersion;
        session.user.firstName = (state.profile ? p.firstName : token.firstName) || null;
        session.user.lastName = (state.profile ? p.lastName : token.lastName) || null;
        session.user.preferredName = (state.profile ? p.preferredName : token.preferredName) || null;
        session.user.shareFirstName = (state.profile ? p.shareFirstName : token.shareFirstName) ?? true;
        session.user.profilePhotoUrl = (state.profile ? p.profilePhotoUrl : token.profilePhotoUrl) || null;
        session.user.name = (state.profile ? p.name : token.displayName) || session.user.name;
        session.user.photoNoticeAgreedAt = token.photoNoticeAgreedAt || null;
        session.sessionVersion = sessionVersion;
        // Still to see the "what's new" story, to say they're 18 or over or to
        // agree to the community guidelines (which nothing gets past).
        session.whatsNew = storyDue(state);
        session.guidelinesDue = state.guidelinesDue;
        // For the website's menu. Never in the app's session below.
        session.supportOpen = isSupportOpen();
        session.signInId = token.signInId || null;
        noteUse({ id: session.signInId, app: null });
      }
      return session;
    }
  },
  events: {
    signOut: ({ token }) => endSignIn(token?.signInId)
  },
  pages: {
    signIn: '/login'
  },
  secret: process.env.NEXTAUTH_SECRET
};

// The app calls the same routes with "Authorization: Bearer <app token>"
// (see lib/requestUser.js), so admins can manage everything from the app.
async function getAppSession() {
  const requestHeaders = await headers();
  const header = requestHeaders.get('authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const claims = verifyAppToken(header.slice(7));
  if (!claims) return null;
  const state = await getMemberSessionState(claims.sub);
  if (!state || claims.sv !== state.globalVersion || (claims.uv ?? 0) !== state.userVersion) return null;
  if (!appTokenAllowed(state)) return null;
  const user = await prisma.user.findUnique({ where: { id: claims.sub } });
  if (!user) return null;
  noteUse({ id: tokenSignInId(claims), userId: user.id, app: appAbout(requestHeaders) });
  return {
    user: { id: user.id, role: user.role, name: getDisplayName(user), instagramHandle: user.instagramHandle }
  };
}

export async function requireAuth(role) {
  const session = (await getAppSession()) || (await getServerSession(authOptions));
  if (!session?.user) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }
  if (role && session.user.role !== role) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  return session;
}
