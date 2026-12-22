import prisma from '@/lib/prisma';
import PageHeader from '@/components/ui/PageHeader';
import SettingsPanel from '@/components/admin/SettingsPanel';
import { getComingSoonConfig } from '@/lib/comingSoonConfig';
import { photoNoticeStats, personFor, PERSON_SELECT } from '@/lib/adminData';
import { countWords } from '@/lib/adminTime';
import { requireAdminPage } from '@/lib/adminPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Settings | Manchester Gents admin' };

// Settings (was Security): who can get in, the photography notice, the club's
// share card, and logging everyone out.
export default async function AdminSettingsPage() {
  await requireAdminPage();
  const [comingSoon, notice, requests, approvedCount] = await Promise.all([
    getComingSoonConfig(),
    photoNoticeStats(),
    prisma.betaRequest.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, userId: true, email: true, instagramHandle: true, platform: true, message: true, createdAt: true, user: { select: PERSON_SELECT } }
    }),
    prisma.user.count({ where: { betaApprovedAt: { not: null } } })
  ]);
  const lead = requests.length
    ? `${countWords(requests.length, { capital: true })} ${requests.length === 1 ? 'member is' : 'members are'} waiting for app access. Everything else is as you left it.`
    : 'Nothing waiting. Everything is as you left it.';
  return (
    <>
      <PageHeader title="Settings" lead={lead} />
      <SettingsPanel
        comingSoon={{ enabled: Boolean(comingSoon.enabled), disableAt: comingSoon.disableAt ? new Date(comingSoon.disableAt).toISOString() : null }}
        photoNotice={{ ...notice, updatedAt: notice.updatedAt ? notice.updatedAt.toISOString() : null }}
        requests={requests.map(({ user, createdAt, ...r }) => ({ ...r, createdAt: createdAt.toISOString(), person: personFor(user) }))}
        approvedCount={approvedCount}
      />
    </>
  );
}
