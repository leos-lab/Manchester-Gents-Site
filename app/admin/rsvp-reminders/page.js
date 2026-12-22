import MessagesPage from '@/components/admin/MessagesPage';
import { requireAdminPage } from '@/lib/adminPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Messages | Manchester Gents admin' };

// The old RSVP reminders page: the Messages composer, starting with members
// who haven't replied to the next night, and the list to remind one by one.
export default async function AdminRsvpRemindersPage(props) {
  await requireAdminPage();
  const searchParams = await props.searchParams;
  return <MessagesPage preset={{ nightId: searchParams?.night, audience: 'NOT_RSVPED' }} />;
}
