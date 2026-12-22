import { PINSTRIPE_SITE_SLUG } from '@/lib/pinstripe';
import PageHeader from '@/components/ui/PageHeader';
import PhotoCurator from '@/components/admin/PhotoCurator';
import { photoNights } from '@/lib/adminPhotos';
import { requireAdminPage } from '@/lib/adminPage';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Photos | Manchester Gents admin' };

// Photos: each night's gallery by its cover. Feature the best, hide what
// shouldn't be seen, use any photo as a night's cover.
export default async function AdminPhotosPage(props) {
  await requireAdminPage();
  const searchParams = await props.searchParams;
  const { nights, coverTargets } = await photoNights();
  const initial = nights.some((n) => n.id === searchParams?.night) ? searchParams.night : nights[0]?.id;
  const noCover = coverTargets.filter((n) => new Date(n.startTime) > new Date() && !n.coverImageUrl);
  return (
    <>
      <PageHeader
        title="Photos"
        lead={`Choose a night, feature its best photos and hide any that shouldn’t be seen.${
          noCover.length ? ` ${noCover.map((n) => n.title).join(' and ')} ${noCover.length === 1 ? 'still needs a cover' : 'still need covers'}: any photo here can be one.` : ''
        }`}
      />
      <PhotoCurator
        nights={nights}
        initialNightId={initial}
        coverTargets={coverTargets}
        apiBase={(process.env.NEXT_PUBLIC_PINSTRIPE_API_URL || '').replace(/\/+$/, '')}
        siteSlug={PINSTRIPE_SITE_SLUG}
      />
    </>
  );
}
