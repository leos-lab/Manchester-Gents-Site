import CredentialsProvider from 'next-auth/providers/credentials';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import prisma from './prisma';
import { verifyChatToken } from './chatToken';
import { verifyPassword } from './password';
import { getDisplayName } from './displayName';
import { getSessionVersion, verifySessionRefresh } from './sessionVersion';
import { normalizeNextAuthUrl } from './canonicalAuthUrl';
import { isRateLimited } from './rateLimit';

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
        if (await isRateLimited({ headers: new Headers(req?.headers || {}) }, 'RL_LOGIN', identifier)) {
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
        if (!user) {
          throw new Error('Account not found.');
        }
        const isValid = await verifyPassword(credentials.password, user.passwordHash);
        if (!isValid) {
          throw new Error('Incorrect password.');
        }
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
      const sessionVersion = await getSessionVersion();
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
        token.sessionVersion = sessionVersion;
        token.userSessionVersion = user.sessionVersion ?? 0;
      } else {
        token.sessionVersion = token.sessionVersion || sessionVersion;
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
      const sessionVersion = await getSessionVersion();
      if (token.sessionVersion !== sessionVersion) {
        return null;
      }
      // Signed out if this member has reset their password since signing in.
      const member = await prisma.user.findUnique({
        where: { id: token.id || token.sub },
        select: { sessionVersion: true, role: true }
      });
      if (!member || member.sessionVersion !== (token.userSessionVersion ?? 0)) {
        return null;
      }
      if (token) {
        // From the database, so making or removing an admin takes effect straight away.
        session.user.role = member.role || token.role;
        session.user.instagramHandle = token.instagramHandle;
        session.user.id = token.id || token.sub;
        session.user.sessionVersion = member.sessionVersion;
        session.user.firstName = token.firstName || null;
        session.user.lastName = token.lastName || null;
        session.user.preferredName = token.preferredName || null;
        session.user.shareFirstName = token.shareFirstName ?? true;
        session.user.profilePhotoUrl = token.profilePhotoUrl || null;
        session.user.name = token.displayName || session.user.name;
        session.user.photoNoticeAgreedAt = token.photoNoticeAgreedAt || null;
        session.sessionVersion = sessionVersion;
      }
      return session;
    }
  },
  pages: {
    signIn: '/login'
  },
  secret: process.env.NEXTAUTH_SECRET
};

// The app calls the same routes with "Authorization: Bearer <app token>"
// (see lib/requestUser.js), so admins can manage everything from the app.
async function getAppSession() {
  const header = (await headers()).get('authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const claims = verifyChatToken(header.slice(7), process.env.CHAT_TOKEN_SECRET);
  if (!claims || claims.kind !== 'app' || claims.sv !== (await getSessionVersion())) return null;
  const user = await prisma.user.findUnique({ where: { id: claims.sub } });
  if (!user || (claims.uv ?? 0) !== user.sessionVersion) return null;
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
