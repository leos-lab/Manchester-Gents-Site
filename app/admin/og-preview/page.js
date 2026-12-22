import { redirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { requireAdminPage } from '@/lib/adminPage';

// The old share-card preview: each night's cards are on its Sharing tab, the
// club's own card in Settings. ?event=<id or slug> goes to that night.
export default async function AdminOgPreviewPage(props) {
  await requireAdminPage();
  const searchParams = await props.searchParams;
  const key = typeof searchParams?.event === 'string' ? searchParams.event : null;
  if (key) {
    const event = await prisma.event.findFirst({ where: { OR: [{ id: key }, { slug: key }] }, select: { slug: true } });
    if (event) redirect(`/events/${event.slug}/admin?tab=sharing`);
  }
  redirect('/admin/settings#share-card');
}
