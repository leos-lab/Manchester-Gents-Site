import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { currentNight } from '@/lib/tonight';
import PageHeader from '@/components/ui/PageHeader';
import Button from '@/components/ui/Button';
import { requireAdminPage } from '@/lib/adminPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'On the door | Manchester Gents admin' };

// "On the door" in the admin menu: the door list for tonight's night (or the
// next one, or the last one for a few days after).
export default async function AdminDoorPage() {
  await requireAdminPage();
  const events = await prisma.event.findMany({
    where: { published: true, startTime: { gte: new Date(Date.now() - 5 * 86_400_000) } },
    orderBy: { startTime: 'asc' },
    select: { id: true, slug: true, title: true, startTime: true, createdAt: true }
  });
  const current = currentNight(events);
  if (current) redirect(`/events/${current.event.slug}/admin/door`);
  return (
    <PageHeader
      title="On the door"
      lead="There’s no night coming up, so there’s no door list. Plan a night and its door list appears here on the day."
      actions={
        <Button href="/admin/create-event">Plan a night</Button>
      }
    />
  );
}
