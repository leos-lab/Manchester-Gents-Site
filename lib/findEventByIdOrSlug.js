// A published night by id, else by slug: the website's links carry slugs
// (/events/<slug>) and the app's screens carry ids. Same `published: true`
// rule either way, so a slug for a night the viewer can't see answers exactly
// as an id would (null). `db` is the Prisma client (a stub in tests).
export async function findEventByIdOrSlug(db, value, select) {
  const key = typeof value === 'string' ? value.trim() : '';
  if (!key || key.length > 200) return null;
  const byId = await db.event.findFirst({
    where: { id: key, published: true },
    select
  });
  if (byId) return byId;
  return db.event.findFirst({ where: { slug: key, published: true }, select });
}
