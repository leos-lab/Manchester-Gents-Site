import MessagesPage from '@/components/admin/MessagesPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Messages | Manchester Gents admin' };

// Announcements and RSVP reminders in one composer. ?night=<id>&to=ALL|GOING|NOT_RSVPED.
export default async function AdminMessagesPage(props) {
  const searchParams = await props.searchParams;
  return <MessagesPage preset={{ nightId: searchParams?.night, audience: searchParams?.to }} />;
}
