import prisma from '@/lib/prisma';
import { getBaseUrl } from '@/lib/appUrl';
import { REAL_NIGHT } from '@/lib/testNights';

export const dynamic = 'force-dynamic';

// /sitemap.xml: the public pages and every published night's page (test
// nights left out). Test copies
// of the site are noindex anyway (next.config.js).
export default async function sitemap() {
  const base = getBaseUrl().replace(/\/$/, '');
  const pages = ['/', '/events', '/get-the-app', '/privacy', '/delete-account', '/guidelines', '/register', '/login'].map((path) => ({
    url: `${base}${path}`,
    changeFrequency: path === '/' || path === '/events' ? 'daily' : 'monthly',
    priority: path === '/' ? 1 : 0.6
  }));
  let events = [];
  try {
    events = await prisma.event.findMany({
      where: { published: true, ...REAL_NIGHT, NOT: { slug: { startsWith: 'e2e-' } } },
      select: { slug: true, updatedAt: true },
      orderBy: { startTime: 'desc' },
      take: 500
    });
  } catch (error) {
    console.error('Sitemap: events unavailable', error);
  }
  return [
    ...pages,
    ...events.map((e) => ({ url: `${base}/events/${e.slug}`, lastModified: e.updatedAt, changeFrequency: 'weekly', priority: 0.8 }))
  ];
}
