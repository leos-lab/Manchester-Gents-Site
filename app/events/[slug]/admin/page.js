import NightAdminPage from '@/components/admin/NightAdminPage';
import prisma from '@/lib/prisma';
import { requireAdminPage } from '@/lib/adminPage';

export const dynamic = 'force-dynamic';
export async function generateMetadata(props) {
  const params = await props.params;
  await requireAdminPage(`/events/${params.slug}/admin`);
  const event = await prisma.event.findUnique({ where: { slug: params.slug }, select: { title: true } }).catch(() => null);
  return { title: `${event?.title || 'Night'} | Manchester Gents admin`, robots: { index: false } };
}

const TABS = new Set(['guests', 'details', 'sharing', 'photos']);

// A night's admin: guest list (default), details (the night editor), sharing
// and photos, as tabs (?tab=).
export default async function EventAdminPage(props) {
  const params = await props.params;
  const searchParams = await props.searchParams;
  const session = await requireAdminPage(`/events/${params.slug}/admin`);
  const tab = TABS.has(searchParams?.tab) ? searchParams.tab : 'guests';
  return <NightAdminPage slug={params.slug} tab={tab} show={searchParams?.show} session={session} />;
}
