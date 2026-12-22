// Photos the cover picker offers, from the same places as the website's
// (components/admin/CoverPicker.js): this night's gallery, earlier nights at
// the same venue (GET /api/v1/admin/cover-options, which also says where
// Pinstripe is), and the night's promo photos. Galleries are read straight
// from Pinstripe, as the website does.
import { api, request } from '../../lib/api';
import { normalise } from '../../lib/gallery';
import { passFetch } from '../../lib/passFetch';
import { venueShortName } from '../../lib/tonight';

const PER_NIGHT = 24;
const enc = encodeURIComponent;

// One gallery's photos, normalised as the app's gallery screens use them.
// create: { title, date } for a gallery our server makes (cover-options): if it
// isn't there yet, it reads as empty.
// pass, newPass: as src/lib/passFetch.js takes them.
async function galleryPhotos(b, slug, { limit = 100, create = null, pass, newPass } = {}) {
  if (!b || !slug) return [];
  const params = new URLSearchParams({ status: 'uploaded', page: '1', limit: String(limit) });
  if (create) {
    params.set('createIfMissing', 'true');
    params.set('eventTitle', create.title || slug);
    if (create.date) params.set('eventDate', create.date);
  }
  try {
    const res = await passFetch(pass, newPass)(`${b.apiBase}/api/sites/${enc(b.siteSlug)}/events/${enc(slug)}/photos?${params}`);
    if (res.status === 404) return [];
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.success) return [];
    return (body.data?.photos || []).map(normalise).filter((p) => p.thumb && p.full);
  } catch {
    return [];
  }
}

const newPass = (eventId, options) => () => api.admin.galleryPass(eventId, options).then((r) => r.gallery.pass);

const dateOnly = (value) => (value ? new Date(value).toISOString().slice(0, 10) : undefined);

// Everything the picker shows:
//   photos { night, venue, promo } each [{ id, thumb, full, width, height, label }]
//   promoGallery  where an uploaded photo goes (the night's promo photos), or null
//   venueCover    the latest earlier night at this venue with a cover, or null
//   uploaderName  who an uploaded promo photo is credited to
export async function loadCoverPhotos({ eventId, title, location, startTime, uploaderName }) {
  const params = new URLSearchParams();
  if (eventId) params.set('eventId', eventId);
  params.set('location', location || '');
  if (startTime) params.set('before', new Date(startTime).toISOString());
  const options = await request(`/api/v1/admin/cover-options?${params}`);
  const night = options.thisNight;
  const venueNights = options.venueNights || [];
  // Pinstripe's address and the club's site slug come with the options.
  const b = options.apiBase && options.siteSlug ? { apiBase: options.apiBase, siteSlug: options.siteSlug } : null;
  const short = venueShortName(location);
  const name = title || night?.title || 'this night';
  const by = (p) => (p.uploaderName ? `, photo by ${p.uploaderName}` : '');
  const create = night ? { title: `${name} promo photos`, date: dateOnly(startTime) } : null;

  const promo = night ? { pass: night.assetsPass, newPass: newPass(night.id, { assets: true }) } : null;

  const [nightPhotos, venuePhotos, promoPhotos] = await Promise.all([
    night ? galleryPhotos(b, night.gallerySlug, { pass: night.galleryPass, newPass: newPass(night.id) }) : [],
    Promise.all(
      venueNights.slice(0, 4).map(async (n) => {
        const label = `${n.title}${short ? ` at ${short}` : ''}`;
        const own = n.coverImageUrl
          ? [{ id: `cover-${n.id}`, thumb: n.coverImageUrl, medium: n.coverImageUrl, full: n.coverImageUrl, width: null, height: null, label: `the cover of ${label}` }]
          : [];
        const photos = await galleryPhotos(b, n.gallerySlug, { limit: PER_NIGHT, pass: n.galleryPass, newPass: newPass(n.id) });
        return [...own, ...photos.filter((p) => p.full !== n.coverImageUrl).map((p) => ({ ...p, label: `${label}${by(p)}` }))];
      })
    ).then((lists) => lists.flat()),
    night ? galleryPhotos(b, night.assetsSlug, { create, ...promo }) : []
  ]);

  return {
    photos: {
      night: nightPhotos.map((p) => ({ ...p, label: `${name}${by(p)}` })),
      venue: venuePhotos,
      promo: promoPhotos.map((p) => ({ ...p, label: `a promo photo for ${name}` }))
    },
    promoGallery:
      b && night
        ? {
            apiBase: b.apiBase,
            siteSlug: b.siteSlug,
            eventSlug: night.assetsSlug,
            ...promo,
            eventTitle: create.title,
            eventDate: create.date,
            uploaderName: uploaderName || 'Manchester Gents'
          }
        : null,
    venueCover: venueNights.find((n) => n.coverImageUrl) || null
  };
}
