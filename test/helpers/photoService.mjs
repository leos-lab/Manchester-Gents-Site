// The photo service (Pinstripe-API) in memory, as the website's server uses it:
// gallery photos, which it can stop showing (and never show again) or be given,
// and members' photos, which it can only hand to someone else or delete. Put it
// in place of fetch.
export function photoService({ site = 'manchestergents' } = {}) {
  const service = {
    gallery: new Map(), // id → { id, status, uploaderName, createdAt, site: { slug }, event: { title } }
    members: new Map(), // id → { id, memberRef, kind, bytes, type, createdAt, site }
    asked: [], // "GET /api/photos/p1", in order
    down: false,
    slow: null, // a promise: nothing is answered before it's done
    spoil: false, // true: a new photo isn't stored as it was sent
    full: false, // true: it takes no more members' photos
    unheard: 0, // so many photos are added to a gallery, but the reply is lost
    lost: new Set(), // the ids of members' photos whose files aren't there
    addGallery: (id, more = {}) => service.gallery.set(id, { id, status: 'uploaded', uploaderName: 'Kit', createdAt: '2026-12-01T20:00:00.000Z', takenAt: null, originalFilename: `${id}.jpg`, bytes: `bytes of ${id}`, type: 'image/jpeg', site: { slug: site }, event: { slug: 'winter', title: 'Winter Social' }, ...more }),
    addMember: (id, memberRef, more = {}) => service.members.set(id, { id, memberRef, kind: 'avatar', bytes: `bytes of ${id}`, type: 'image/jpeg', createdAt: '2026-11-02T10:00:00.000Z', site, ...more })
  };
  const ok = (data) => Response.json({ success: true, data });
  const no = (status) => Response.json({ success: false, error: 'No.' }, { status });
  const galleryShape = ({ bytes, type, ...photo }) => {
    const urls = Object.fromEntries(['thumb', 'medium', 'display'].map((size) => [`${size}Url`, `https://cdn.example/photos/${photo.id}/${size}.webp`]));
    return { ...photo, assets: [{ provider: 'local', url: `https://photos.example/api/photos/${photo.id}/file`, ...urls }] };
  };
  const shape = ({ id, memberRef, kind, createdAt }) => ({ id, memberRef, kind, createdAt, url: kind === 'avatar' ? `https://cdn.example/avatars/${id}.jpg` : null });
  let made = 0;

  service.fetch = async (input, init = {}) => {
    const url = new URL(input);
    const method = init.method || 'GET';
    service.asked.push(`${method} ${url.pathname}`);
    if (service.down) throw new TypeError('fetch failed');
    await service.slow;
    const [, api, what, id, part, ref, last, tail] = url.pathname.split('/');
    if (api !== 'api') throw new Error(`Unexpected request to ${url}`);
    if (what === 'photos') {
      const photo = service.gallery.get(id);
      if (!photo) return no(404);
      if (part === 'file') return photo.status === 'uploaded' ? new Response(photo.bytes, { headers: { 'content-type': photo.type } }) : no(404);
      if (method === 'GET') return ok(galleryShape(photo));
      if (method !== 'DELETE') return no(405);
      if (url.searchParams.get('mode')) throw new Error('The website never deletes a gallery photo for good.');
      if (url.searchParams.get('site') !== photo.site.slug) return no(403);
      photo.status = 'deleted';
      return ok(galleryShape(photo));
    }
    // Photos are added with a token for one gallery, given to the club's server.
    if (what === 'public' && id === 'upload-token') {
      const { siteSlug, eventSlug } = JSON.parse(init.body);
      return init.headers.Authorization === `Bearer ${process.env.PINSTRIPE_MANAGEMENT_TOKEN}` ? ok({ token: `for ${siteSlug}/${eventSlug}` }) : no(403);
    }
    if (what === 'sites' && part === 'events' && last === 'photos' && tail === 'upload' && method === 'POST') {
      if (init.headers.Authorization !== `Bearer for ${id}/${ref}`) return no(401);
      const file = init.body.get('image');
      const newId = `cmback${(made += 1)}`;
      const { title } = [...service.gallery.values()].find((photo) => photo.event.slug === ref)?.event || {};
      service.addGallery(newId, {
        bytes: await file.text(),
        type: file.type,
        originalFilename: file.name,
        uploaderName: init.body.get('uploaderName'),
        takenAt: init.body.get('takenAt'),
        source: init.body.get('source'),
        createdAt: new Date().toISOString(),
        site: { slug: id },
        event: { slug: ref, title }
      });
      if (service.unheard > 0) {
        service.unheard -= 1;
        throw new TypeError('terminated');
      }
      return ok(galleryShape(service.gallery.get(newId)));
    }
    if (what === 'sites' && part === 'events' && last === 'photos' && method === 'GET') {
      const status = url.searchParams.get('status');
      const photos = [...service.gallery.values()].filter((photo) => photo.event.slug === ref && (!status || photo.status === status));
      return ok({ photos: photos.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, Number(url.searchParams.get('limit') || 50)).map(galleryShape), total: photos.length });
    }
    if (what === 'member-photos') {
      const photo = service.members.get(id);
      if (!photo) return no(404);
      if (part === 'file') return service.lost.has(id) ? no(404) : new Response(photo.bytes, { headers: { 'content-type': photo.type } });
      if (method === 'GET') return ok(shape(photo));
      if (url.searchParams.get('site') !== photo.site) return no(403);
      if (method === 'PATCH') photo.memberRef = JSON.parse(init.body).memberRef;
      if (method === 'DELETE') service.members.delete(id);
      return ok(shape(photo));
    }
    if (what === 'sites' && part === 'members' && last === 'photos' && method === 'POST') {
      if (service.full) return no(400);
      const file = init.body.get('file');
      const bytes = service.spoil ? 'something else' : await file.text();
      const newId = `kept${(made += 1)}`;
      service.addMember(newId, ref, { kind: init.body.get('kind'), type: file.type, bytes, site: id });
      return ok(shape(service.members.get(newId)));
    }
    if (what === 'sites' && part === 'members' && method === 'DELETE') {
      for (const photo of [...service.members.values()]) if (photo.memberRef === ref) service.members.delete(photo.id);
      return ok({});
    }
    throw new Error(`Unexpected request to ${url}`);
  };
  return service;
}
