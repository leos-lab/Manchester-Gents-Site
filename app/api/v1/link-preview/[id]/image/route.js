import prisma from '@/lib/prisma';
import { ApiError, v1 } from '@/lib/apiV1';
import { fetchPreviewImage } from '@/lib/linkPreview';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ID = /^[a-z0-9]{1,64}$/i;

// A link preview's picture, fetched from its site through our own (phones
// and browsers never contact the other site). Public: the card is shown in
// chats, and the id is only known from one. Fetched with the same guard as
// the page (no local addresses on any hop, at most 3 redirects, 5 seconds),
// up to 5 MB and images only, never SVG. Kept at the edge for 7 days, as
// long as the preview itself. Clients add ?v=<imageVersion> so a new picture
// gets a new address; the query is ignored here.
export const GET = v1(
  async ({ params }) => {
    const id = String(params.id || '');
    if (!ID.test(id)) throw new ApiError('No picture for that link.', 404);
    const row = await prisma.linkPreview.findUnique({ where: { id }, select: { imageUrl: true } });
    if (!row?.imageUrl) throw new ApiError('No picture for that link.', 404);

    const image = await fetchPreviewImage(row.imageUrl);
    if (!image) {
      return Response.json({ error: 'Couldn’t load that picture.' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
    }
    return new Response(image.bytes, {
      headers: {
        'Content-Type': image.contentType,
        'Content-Length': String(image.bytes.byteLength),
        // Fetched from the source once, then kept at the edge (s-maxage for
        // Vercel, CDN-Cache-Control for Cloudflare) and in the client.
        'Cache-Control': 'public, max-age=604800, s-maxage=604800, immutable',
        'CDN-Cache-Control': 'public, max-age=604800',
        'X-Content-Type-Options': 'nosniff',
        // Shown as a picture only, never as a page.
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Content-Disposition': 'inline'
      }
    });
  },
  { auth: 'public' }
);
