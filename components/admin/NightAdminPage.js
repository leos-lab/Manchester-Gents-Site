import { notFound } from 'next/navigation';
import AdminShell from './AdminShell';
import NightHeader from './NightHeader';
import GuestList from './GuestList';
import { sendsToRealMembersFromTest } from './testSite';
import NightEditor from './NightEditor';
import SharingPanel from './SharingPanel';
import PhotoCurator from './PhotoCurator';
import Button from '@/components/ui/Button';
import { coverForEvent } from '@/lib/covers';
import { loadNight, serialiseNight, addableMembers } from '@/lib/adminNight';
import { photoNights } from '@/lib/adminPhotos';
import { PINSTRIPE_SITE_SLUG } from '@/lib/pinstripe';
import { ensureGallery } from '@/lib/pinstripeMedia';
import { galleryPass } from '@/lib/galleryPass';
import { londonDateLabel } from '@/lib/adminTime';

const apiBase = () => (process.env.NEXT_PUBLIC_PINSTRIPE_API_URL || '').replace(/\/+$/, '');

// A night's admin page: /events/[slug]/admin (?tab=details|sharing|photos)
// and /events/[slug]/assets (the Sharing tab). Callers check for an admin.
export default async function NightAdminPage({ slug, tab = 'guests', show, session }) {
  const night = await loadNight(slug);
  if (!night) notFound();
  const { event, rows, counts } = night;
  const cover = await coverForEvent(event);
  const name = session?.user?.preferredName || session?.user?.firstName || session?.user?.name || 'Manchester Gents';

  let body = null;
  if (tab === 'details') {
    body = <NightEditor event={serialiseNight(event)} going={counts.going} apiBase={apiBase()} siteSlug={PINSTRIPE_SITE_SLUG} />;
  } else if (tab === 'sharing') {
    await ensureGallery(night.assetsSlug, { title: `${event.title} promo photos`, date: event.startTime });
    body = (
      <SharingPanel
        event={serialiseNight(event)}
        defaultDetail={`${londonDateLabel(event.startTime)}${event.location ? `, ${event.location}` : ''}`}
        apiBase={apiBase()}
        siteSlug={PINSTRIPE_SITE_SLUG}
        assetsSlug={night.assetsSlug}
        assetsPass={galleryPass(night.assetsSlug, { upload: true })}
        uploaderName={name}
      />
    );
  } else if (tab === 'photos') {
    const { coverTargets } = await photoNights();
    const self = { id: event.id, title: event.title, startTime: event.startTime.toISOString(), coverImageUrl: event.coverImageUrl };
    body = (
      <PhotoCurator
        single
        nights={[{ ...self, gallerySlug: night.gallerySlug, galleryPass: galleryPass(night.gallerySlug), featuredPhotoIds: event.featuredPhotoIds, cover }]}
        initialNightId={event.id}
        coverTargets={coverTargets.some((t) => t.id === event.id) ? coverTargets : [self, ...coverTargets]}
        apiBase={apiBase()}
        siteSlug={PINSTRIPE_SITE_SLUG}
      />
    );
  } else {
    body = (
      <GuestList event={serialiseNight(event)} rows={rows} members={await addableMembers()} show={show} testSite={await sendsToRealMembersFromTest()} />
    );
  }

  const actions =
    tab === 'sharing' || tab === 'details' ? (
      <Button href={`/events/${event.slug}`} variant="ghost" size="sm">
        Open the night’s page
      </Button>
    ) : (
      <Button href={`/events/${event.slug}/admin/door`} variant="ghost" size="sm">
        Open the door list
      </Button>
    );

  return (
    <AdminShell>
      <NightHeader event={event} cover={cover} counts={counts} tab={tab} actions={actions} />
      {body}
    </AdminShell>
  );
}
