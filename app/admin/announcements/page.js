import MessagesPage from '@/components/admin/MessagesPage';
import { requireAdminPage } from '@/lib/adminPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Messages | Manchester Gents admin' };

// The old Announcements page: the Messages composer, starting with every member.
export default async function AdminAnnouncementsPage(props) {
  await requireAdminPage();
  const searchParams = await props.searchParams;
  return <MessagesPage preset={{ nightId: searchParams?.night, audience: searchParams?.to || 'ALL' }} />;
}
