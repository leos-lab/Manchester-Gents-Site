/* eslint-disable @next/next/no-img-element */
import { ImageResponse } from 'next/og';
import { getOgFonts, getOgLogoDataUrl } from '@/lib/og';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 3600;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image() {
  const logo = getOgLogoDataUrl();
  const fonts = await getOgFonts();
  return new ImageResponse(
    (
      <div
        style={{
          width: '1200px',
          height: '630px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          background: 'linear-gradient(140deg, #111f33 0%, #0b1523 60%, #1c2f4d 100%)',
          color: '#f7f4ed',
          fontFamily: 'Inter',
          gap: 48,
          textAlign: 'center',
          padding: '80px'
        }}
      >
        <img
          src={logo}
          alt="Manchester Gents"
          width={420}
          height={160}
          style={{ objectFit: 'contain', marginBottom: '8px' }}
        />
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
            maxWidth: 760,
            alignItems: 'center'
          }}
        >
          <h1 style={{ fontFamily: 'Thelorin', fontWeight: 400, fontSize: 84, margin: 0, lineHeight: 1, textAlign: 'center' }}>Manchester Gents</h1>
          <p style={{ fontSize: 30, margin: 0, opacity: 0.8, textAlign: 'center' }}>
            Relaxed socials for suited gents at The Lodge: drinks, conversation and effortless style.
          </p>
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
