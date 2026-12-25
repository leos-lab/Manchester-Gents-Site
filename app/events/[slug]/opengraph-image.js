/* eslint-disable @next/next/no-img-element */
import { ImageResponse } from 'next/og';
import prisma from '@/lib/prisma';
import { coverForEvent } from '@/lib/covers';
import { CLUB_LINE, fetchOgImageArrayBuffer, getOgFonts, getOgLogoDataUrl, getOgLogoInColour } from '@/lib/og';
import { isHeldPicture } from '@/lib/heldPhotos';
import { isOurPhoto } from '@/lib/photoUrls';
import { getConfirmedSession } from '@/lib/session';
import { SHARE_CARD_SIZE, shareCardColours, shareCardText } from '@/lib/shareCard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// Generating one takes 2–3 s of CPU; keep each for an hour.
const KEEP = 'public, max-age=3600, s-maxage=3600';
// With one of our photos behind the words: minutes, as a photo can be hidden.
const KEEP_BRIEFLY = 'public, max-age=300, s-maxage=300';
// A draft's or test night's card is for admins only, and the club's card stands
// in for it just until it's a published, real night: neither may be kept.
const DONT_KEEP = 'private, no-store';

const CLUB_CARD = { title: 'Manchester Gents', subtitle: CLUB_LINE, detail: 'Manchester' };

export default async function Image({ params } = {}) {
  const logo = getOgLogoDataUrl();
  const fonts = await getOgFonts();
  const draw = (text, { cache = KEEP, ...look } = {}) => renderOgCard({ logo, fonts, ...text, ...look, cache });
  try {
    const slug = (await params)?.slug;
    if (!slug) {
      throw new Error('Missing slug');
    }

    const event = await prisma.event.findUnique({
      where: { slug },
      select: {
        id: true,
        title: true,
        subtitle: true,
        startTime: true,
        location: true,
        coverImageUrl: true,
        coverFocus: true,
        backgroundColor: true,
        photosOgTitle: true,
        photosOgSubtitle: true,
        photosOgDetail: true,
        isTest: true,
        published: true
      }
    });

    // A draft or test night has the club's card, except for an admin looking at
    // its Sharing tab.
    if (!event) return draw(CLUB_CARD, { cache: DONT_KEEP });
    const isPublic = event.published && !event.isTest;
    if (!isPublic && (await getConfirmedSession())?.user?.role !== 'ADMIN') return draw(CLUB_CARD, { cache: DONT_KEEP });

    // Only the cover an admin chose for this night: not one borrowed from
    // another night, nor a gallery photo, which only members can open.
    const cover = await coverForEvent(event, { borrow: false });
    const url = cover?.url && !(await isHeldPicture(cover.url)) ? cover.url : null;
    const coverData = await fetchOgImageArrayBuffer(url);
    const look = { cache: !isPublic ? DONT_KEEP : isOurPhoto(url) ? KEEP_BRIEFLY : KEEP };
    if (coverData) {
      look.coverData = coverData;
    } else {
      look.colours = shareCardColours(event.backgroundColor);
      if (look.colours) look.logo = await getOgLogoInColour(look.colours.logo);
    }
    return draw(shareCardText(event), look);
  } catch (error) {
    console.error('Event OpenGraph image error:', error);
    return draw(CLUB_CARD, { cache: DONT_KEEP });
  }
}

const FILL = { position: 'absolute', top: 0, left: 0, width: `${SHARE_CARD_SIZE.width}px`, height: `${SHARE_CARD_SIZE.height}px` };

// A long name gets smaller letters, so it keeps to two or three lines.
const titleSize = (title) => (title.length <= 28 ? 84 : title.length <= 50 ? 68 : 54);
const clamp = (lines) => ({ display: 'block', lineClamp: lines });

function renderOgCard({ logo, fonts, title, subtitle, detail, coverData, colours, cache }) {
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
          background: colours?.background || 'linear-gradient(160deg, #102033 0%, #0b1523 55%, #20344e 100%)',
          color: colours?.text || '#f7f4ed',
          fontFamily: 'Inter',
          padding: '60px 90px',
          gap: 36,
          position: 'relative',
          overflow: 'hidden'
        }}
      >
        {coverData && <img src={coverData} alt="" width={1200} height={630} style={{ ...FILL, objectFit: 'cover' }} />}
        {/* Dark behind the words, clear on the right so the photo shows. */}
        {coverData && (
          <div
            style={{
              ...FILL,
              display: 'flex',
              backgroundImage: 'linear-gradient(90deg, rgba(8, 14, 24, 0.94) 0%, rgba(8, 14, 24, 0.84) 50%, rgba(8, 14, 24, 0.35) 100%)'
            }}
          />
        )}
        <img src={logo} alt="Manchester Gents" width={360} height={140} style={{ objectFit: 'contain', position: 'relative' }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 860, position: 'relative' }}>
          <h1 style={{ fontFamily: 'Thelorin', fontWeight: 400, fontSize: titleSize(title), margin: 0, lineHeight: 1.05, ...clamp(3) }}>{title}</h1>
          <p style={{ fontFamily: 'Playfair Display', fontWeight: 500, fontSize: 36, margin: 0, lineHeight: 1.3, opacity: 0.92, ...clamp(2) }}>{subtitle}</p>
          <p style={{ fontSize: 28, fontWeight: 600, margin: 0, lineHeight: 1.35, ...clamp(2) }}>{detail}</p>
        </div>
      </div>
    ),
    {
      width: size.width,
      height: size.height,
      fonts,
      headers: { 'Cache-Control': cache }
    }
  );
}
