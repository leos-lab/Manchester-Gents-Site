import { agreedToGuidelines } from '@/lib/guidelinesVersion';
import prisma from '@/lib/prisma';
import { getConfirmedSession } from '@/lib/session';

const longDate = (value) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }).format(value);

// Whoever's looking at the guidelines, long or short: `asks`, a member who hasn't
// agreed to them as they are now; and `said`, when they did, for under the title.
export async function guidelinesReader() {
  const session = await getConfirmedSession();
  const member = session?.user?.id
    ? await prisma.user
        .findUnique({ where: { id: session.user.id }, select: { termsAgreed: true, termsSignedAt: true, guidelinesVersion: true, guidelinesAgreedAt: true } })
        .catch(() => null)
    : null;
  const asks = Boolean(member) && !agreedToGuidelines(member);
  let said = null;
  if (asks && member.termsSignedAt) said = `We’ve updated these since you agreed to them on ${longDate(member.termsSignedAt)}.`;
  else if (!asks && member?.guidelinesAgreedAt) said = `You agreed to these on ${longDate(member.guidelinesAgreedAt)}.`;
  return { asks, said };
}
