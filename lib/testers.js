// Beta testers on dev and UAT: who can use /selected-beta-tester, and choosing
// them (Admin, Beta testers). None of it exists on the live site.
import prisma from './prisma';
import { ApiError } from './apiV1';
import { getBaseUrl } from './appUrl';
import { getDisplayName } from './displayName';
import { sendTesterInviteEmail } from './email';
import { isRefusedAddress } from './mailErrors';
import { findMemberByEmail } from './memberEmail';
import { requestHost, stageFromHost } from './stage';
import { TESTER_PATH } from './testerTasks';

export const isTester = (user) => user?.role === 'ADMIN' || Boolean(user?.betaApprovedAt);

export function requireTestSite(request) {
  if (stageFromHost(requestHost(request.headers)) === 'prod') throw new ApiError('Not found.', 404);
}

// For the page's own API calls: on a test site, by someone in the test. Asks the
// database, as access can be taken away while they're signed in.
export async function requireTester(request, user) {
  requireTestSite(request);
  const member = await prisma.user.findUnique({
    where: { id: user.id },
    select: { id: true, email: true, role: true, betaApprovedAt: true, isTest: true, firstName: true, lastName: true, preferredName: true, shareFirstName: true, name: true, instagramHandle: true }
  });
  if (!isTester(member)) throw new ApiError('This is for selected testers. Ask to join on Get the app.', 403);
  return member;
}

const MEMBER = {
  id: true, email: true, role: true, isPlaceholder: true, betaApprovedAt: true,
  firstName: true, lastName: true, preferredName: true, shareFirstName: true, name: true, instagramHandle: true
};

// Emails the invitation. Resolves to what went wrong, in words, or null.
async function invite({ testerId, to, member }) {
  try {
    const { sent } = await sendTesterInviteEmail({
      to,
      name: member ? member.preferredName?.trim() || member.firstName?.trim() : null,
      member: Boolean(member),
      pageUrl: `${getBaseUrl()}${TESTER_PATH}`
    });
    if (!sent) return 'the email couldn’t be sent';
  } catch (error) {
    console.error('Tester invitation failed', error?.message || error);
    return isRefusedAddress(error) ? 'their address can’t receive email' : 'the email couldn’t be sent';
  }
  await prisma.betaTester.update({ where: { id: testerId }, data: { invitedAt: new Date() } });
  return null;
}

// Lets a member in straight away and, with `email`, invites them. The access
// comes first: a failed email never leaves someone chosen but shut out.
export async function chooseMember(userId, { email = true } = {}) {
  const member = await prisma.user.findUnique({ where: { id: userId }, select: MEMBER });
  if (!member) throw new ApiError('Member not found.', 404);
  if (member.isPlaceholder) throw new ApiError('They haven’t signed up yet. Invite them by email instead.', 409);
  const now = new Date();
  const [tester] = await prisma.$transaction([
    prisma.betaTester.upsert({ where: { userId }, update: {}, create: { userId } }),
    prisma.user.updateMany({ where: { id: userId, betaApprovedAt: null }, data: { betaApprovedAt: now } }),
    // A request of theirs still waiting has been answered.
    prisma.betaRequest.updateMany({ where: { userId, status: 'PENDING' }, data: { status: 'APPROVED', decidedAt: now } })
  ]);
  const problem = email ? await invite({ testerId: tester.id, to: member.email, member }) : null;
  return { id: userId, name: getDisplayName(member), invited: email && !problem, problem };
}

// Invites someone by address. If it's a member's, that member is chosen.
export async function chooseEmail(address, { email = true } = {}) {
  const member = await findMemberByEmail(address);
  if (member) return chooseMember(member.id, { email });
  const tester = await prisma.betaTester.upsert({ where: { email: address }, update: {}, create: { email: address } });
  const problem = email ? await invite({ testerId: tester.id, to: address, member: null }) : null;
  return { id: tester.id, name: address, invited: email && !problem, problem };
}

// Someone has just signed up. If they were invited by email, they're in.
export async function claimInvitation({ id, email }) {
  const { count } = await prisma.betaTester.updateMany({ where: { email, userId: null }, data: { userId: id } });
  if (!count) return false;
  await prisma.user.updateMany({ where: { id, betaApprovedAt: null }, data: { betaApprovedAt: new Date() } });
  return true;
}
