/* eslint-disable @next/next/no-img-element */
import { ImageResponse } from 'next/og';
import prisma from '@/lib/prisma';
import { coverForEvent } from '@/lib/covers';
import { format } from 'date-fns';
import { CLUB_LINE, fetchOgImageArrayBuffer, getOgFonts, getOgLogoDataUrl } from '@/lib/og';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image({ params } = {}) {
  const logo = getOgLogoDataUrl();
  const fonts = await getOgFonts();
  try {
    const slug = params?.slug;
    if (!slug) {
      throw new Error('Missing slug');
    }

    const event = await prisma.event.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        galleryUrl: true,
        title: true,
        subtitle: true,
        startTime: true,
        location: true,
        coverImageUrl: true,
        coverFocus: true,
        featuredPhotoIds: true,
        photosOgTitle: true,
        photosOgSubtitle: true,
        photosOgDetail: true,
        isTest: true,
        published: true
      }
    });

    // A draft or test night never gets a share card of its own: the club's instead.
    if (!event || !event.published || event.isTest) {
      return renderOgCard({ logo, fonts, title: 'Manchester Gents', subtitle: CLUB_LINE, detail: 'Manchester' });
    }

    const title = event?.photosOgTitle || event?.title || 'Manchester Gents Event';
    const subtitle = event?.photosOgSubtitle || event?.subtitle || 'A quarterly suited social in Manchester';
    const detail = event?.photosOgDetail || (event?.startTime
      ? `${format(new Date(event.startTime), 'EEEE d MMMM yyyy')}${event.location ? ` at ${event.location}` : ', Manchester'}`
      : event?.location || 'Manchester, United Kingdom');

    // The night's cover as every page shows it (its own, or for a night still
    // to come one borrowed from the venue or the club).
    // fetchFeatured: a past night's cover is often its featured gallery photo,
    // as on its photos page.
    const cover = await coverForEvent(event, { prisma, fetchFeatured: true }).catch(() => null);
    const coverData = await fetchOgImageArrayBuffer(cover?.url || null);

    return renderOgCard({ logo, fonts, title, subtitle, detail, coverData });
  } catch (error) {
    console.error('Event OpenGraph image error:', error);
    return renderOgCard({
      logo,
      fonts,
      title: 'Manchester Gents',
      subtitle: CLUB_LINE,
      detail: 'Manchester'
    });
  }
}

function renderOgCard({ logo, fonts, title, subtitle, detail, coverData }) {
  return new ImageResponse(
    (
      <div
        style={{
          width: '1200px',
          height: '630px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'flex-start',
          background: 'linear-gradient(160deg, #102033 0%, #0b1523 55%, #20344e 100%)',
          color: '#f7f4ed',
          fontFamily: 'Inter',
          padding: '80px 120px',
          gap: 40,
          position: 'relative',
          overflow: 'hidden'
        }}
      >
        {coverData && (
          <img
            src={coverData}
            alt=""
            width={1200}
            height={630}
            style={{
              position: 'absolute',
              inset: 0,
              width: '1200px',
              height: '630px',
              objectFit: 'cover',
              opacity: 0.42
            }}
          />
        )}
        {coverData && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(90deg, rgba(8, 14, 24, 0.92) 0%, rgba(8, 14, 24, 0.72) 46%, rgba(8, 14, 24, 0.38) 100%)'
            }}
          />
        )}
        <img
          src={logo}
          alt="Manchester Gents"
          width={360}
          height={140}
          style={{ objectFit: 'contain', position: 'relative' }}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 760, position: 'relative' }}>
          <h1 style={{ fontFamily: 'Thelorin', fontWeight: 400, fontSize: 76, margin: 0, lineHeight: 1 }}>{title}</h1>
          <p style={{ fontSize: 30, margin: 0, opacity: 0.85 }}>{subtitle}</p>
          <p style={{ fontSize: 26, margin: 0, opacity: 0.7 }}>{detail}</p>
        </div>
      </div>
    ),
    {
      width: size.width,
      height: size.height,
      fonts,
      // Generating one takes 2–3 s of CPU; keep each for an hour.
      headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=3600' }
    }
  );
}
