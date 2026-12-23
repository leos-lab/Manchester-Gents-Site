import { notFound } from 'next/navigation';
import AdminShell from '@/components/admin/AdminShell';
import DoorList from '@/components/admin/DoorList';
import TextLink from '@/components/ui/TextLink';
import { requireAdminPage } from '@/lib/adminPage';
import { loadNight, addableMembers } from '@/lib/adminNight';
import { nightPhase } from '@/lib/tonight';
import { londonDateLabel } from '@/lib/adminTime';
import { doorWindow, isDoorOpen } from '@/lib/doorWindow';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'On the door | Manchester Gents admin', robots: { index: false } };

// The door list for a night (phone first): tap each gent as he arrives. Open
// from a week before the night until a week after it (lib/doorWindow.js).
export default async function DoorPage(props) {
  const params = await props.params;
  await requireAdminPage(`/events/${params.slug}/admin/door`);
  const night = await loadNight(params.slug);
  if (!night) notFound();
  const { event, rows } = night;
  const tonight = nightPhase(event) === 'tonight';
  const open = isDoorOpen(event);
  const { opens, closes } = doorWindow(event);
  const closedLine = Date.now() < opens ? `The door list opens on ${londonDateLabel(opens)}, a week before.` : `The door list closed on ${londonDateLabel(closes)}, a week after.`;
  return (
    <AdminShell>
      <div className={styles.page}>
        <TextLink href={`/events/${event.slug}/admin`}>{event.title}</TextLink>
        <h1 className={tonight ? styles.titleGold : styles.title}>{tonight ? 'Tonight, on the door' : `${event.title}, on the door`}</h1>
        {tonight ? null : <p className={styles.when}>{`${londonDateLabel(event.startTime)}. ${open ? `Arrivals can be ticked off until ${londonDateLabel(closes)}.` : closedLine}`}</p>}
        {open ? <DoorList eventId={event.id} eventTitle={event.title} rows={rows} members={await addableMembers()} /> : null}
      </div>
    </AdminShell>
  );
}
