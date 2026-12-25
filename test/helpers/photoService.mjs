// The photo service (Pinstripe-API) in memory, as the website's server uses it:
// gallery photos, which it can stop showing, and members' photos, which it can
// only hand to someone else or delete. Put it in place of fetch.
export function photoService({ site = 'manchestergents' } = {}) {
  const service = {
    gallery: new Map(), // id → { id, status, uploaderName, createdAt, site: { slug }, event: { title } }
    members: new Map(), // id → { id, memberRef, kind, bytes, type, createdAt, site }
    asked: [], // "GET /api/photos/p1", in order
    down: false,
    slow: null, // a promise: nothing is answered before it's done
    spoil: false, // true: a new photo isn't stored as it was sent
    addGallery: (id, more = {}) => service.gallery.set(id, { id, status: 'uploaded', uploaderName: 'Kit', createdAt: '2026-12-01T20:00:00.000Z', site: { slug: site }, event: { title: 'Winter Social' }, ...more }),
    addMember: (id, memberRef, more = {}) => service.members.set(id, { id, memberRef, kind: 'avatar', bytes: `bytes of ${id}`, type: 'image/jpeg', createdAt: '2026-11-02T10:00:00.000Z', site, ...more })
  };
  const ok = (data) => Response.json({ success: true, data });
  const no = (status) => Response.json({ success: false, error: 'No.' }, { status });
  const shape = ({ id, memberRef, kind, createdAt }) => ({ id, memberRef, kind, createdAt, url: kind === 'avatar' ? `https://cdn.example/avatars/${id}.jpg` : null });
  let made = 0;

  service.fetch = async (input, init = {}) => {
    const url = new URL(input);
    const method = init.method || 'GET';
    service.asked.push(`${method} ${url.pathname}`);
    if (service.down) throw new TypeError('fetch failed');
    await service.slow;
    const [, api, what, id, part, ref, last] = url.pathname.split('/');
    if (api !== 'api') throw new Error(`Unexpected request to ${url}`);
    if (what === 'photos') {
      const photo = service.gallery.get(id);
      if (!photo) return no(404);
      if (method === 'GET') return ok(photo);
      if (method !== 'DELETE') return no(405);
      if (url.searchParams.get('mode')) throw new Error('The website never deletes a gallery photo for good.');
      if (url.searchParams.get('site') !== photo.site.slug) return no(403);
      photo.status = 'deleted';
      return ok(photo);
    }
    if (what === 'member-photos') {
      const photo = service.members.get(id);
      if (!photo) return no(404);
      if (part === 'file') return new Response(photo.bytes, { headers: { 'content-type': photo.type } });
      if (method === 'GET') return ok(shape(photo));
      if (url.searchParams.get('site') !== photo.site) return no(403);
      if (method === 'PATCH') photo.memberRef = JSON.parse(init.body).memberRef;
      if (method === 'DELETE') service.members.delete(id);
      return ok(shape(photo));
    }
    if (what === 'sites' && part === 'members' && last === 'photos' && method === 'POST') {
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
