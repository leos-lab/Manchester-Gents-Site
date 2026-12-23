import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { openDoorNight } from '@/lib/adminData';
import { londonDateLabel } from '@/lib/adminTime';
import { doorWindow } from '@/lib/doorWindow';
import PageHeader from '@/components/ui/PageHeader';
import Button from '@/components/ui/Button';
import { requireAdminPage } from '@/lib/adminPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'On the door | Manchester Gents admin' };

// "On the door" in the admin menu, there from a week before a night until a
// week after it: that night's door list. Otherwise when the next one opens.
export default async function AdminDoorPage() {
  await requireAdminPage();
  const night = await openDoorNight();
  if (night) redirect(`/events/${night.slug}/admin/door`);
  const next = await prisma.event.findFirst({
    where: { published: true, startTime: { gt: new Date() } },
    orderBy: { startTime: 'asc' },
    select: { slug: true, title: true, startTime: true }
  });
  return (
    <PageHeader
      title="On the door"
      lead={
        next
          ? `The door list for ${next.title} opens on ${londonDateLabel(doorWindow(next).opens)}, a week before.`
          : 'There’s no night coming up, so there’s no door list. Plan a night and its door list opens a week before.'
      }
      actions={
        next ? <Button href={`/events/${next.slug}/admin`}>Open the guest list</Button> : <Button href="/admin/create-event">Plan a night</Button>
      }
    />
  );
}
