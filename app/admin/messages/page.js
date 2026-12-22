import MessagesPage from '@/components/admin/MessagesPage';
import { requireAdminPage } from '@/lib/adminPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Messages | Manchester Gents admin' };

// Announcements and RSVP reminders in one composer. ?night=<id>&to=ALL|GOING|NOT_RSVPED.
export default async function AdminMessagesPage(props) {
  await requireAdminPage();
  const searchParams = await props.searchParams;
  return <MessagesPage preset={{ nightId: searchParams?.night, audience: searchParams?.to }} />;
}
