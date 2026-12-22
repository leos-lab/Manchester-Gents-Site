// In the browser: a new gallery pass from our server, for lib/passFetch.js.
//   path  /api/v1/events/<id>/gallery, or /api/v1/admin/events/<id>/gallery-pass
export async function newGalleryPass(path) {
  const res = await fetch(path, { cache: 'no-store' });
  const json = await res.json().catch(() => null);
  if (res.status === 401) throw new Error('You’ve been signed out. Sign in again to see these photos.');
  if (!res.ok) throw new Error(json?.error || 'This gallery couldn’t be opened just now. Try again in a moment.');
  return json?.gallery?.pass || null;
}
