import NightAdminPage from '@/components/admin/NightAdminPage';
import { requireAdminPage } from '@/lib/adminPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sharing | Manchester Gents admin', robots: { index: false } };

// The old "Event assets" address: now the night's Sharing tab (share cards,
// promo photos, use as the cover).
export default async function EventAssetsPage(props) {
  const params = await props.params;
  const session = await requireAdminPage(`/events/${params.slug}/assets`);
  return <NightAdminPage slug={params.slug} tab="sharing" session={session} />;
}
