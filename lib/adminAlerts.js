// Push alerts to admins' phones for things that need a look: RSVPs and
// cancellations, new member sign-ups, reports, beta requests. (Chat message
// reports are pushed by the chat server.) Never throws: an alert failing must
// not fail the member's action.
//   urgent  a priority notification: for reports, which have a deadline.
//   from  the member whose action it is (an id, or a user with isTest). Test
//         members (User.isTest, the e2e accounts) never alert anyone: every
//         e2e run would otherwise push to every admin's phone.
import prisma from './prisma';
import { pushToUsers } from './expoPush';

export async function isTestMember(from) {
  if (!from) return false;
  if (typeof from === 'object' && typeof from.isTest === 'boolean') return from.isTest;
  const id = typeof from === 'object' ? from.id : from;
  if (!id) return false;
  const user = await prisma.user.findUnique({ where: { id }, select: { isTest: true } }).catch(() => null);
  return Boolean(user?.isTest);
}

export async function notifyAdmins({ title, body, path, from = null, urgent = false }) {
  try {
    if (await isTestMember(from)) return;
    const admins = await prisma.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
    await pushToUsers(
      admins.map((a) => a.id),
      { title, body, data: { path }, urgent }
    );
  } catch (error) {
    console.error('Admin alert failed', error);
  }
}
