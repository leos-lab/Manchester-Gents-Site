import './globals.css';
import Providers from '@/components/Providers';
import { Suspense } from 'react';
import { getSession } from '@/lib/session';
import WhatsNew from '@/components/story/WhatsNew';
import OpenInApp from '@/components/OpenInApp';
import VisitCounter from '@/components/VisitCounter';
import SkipLink from '@/components/SkipLink';
import ServiceWorker from '@/components/ServiceWorker';
import EmailCheckGate from '@/components/EmailCheckGate';
import localFont from 'next/font/local';
import { Inter } from 'next/font/google';
import { CLUB_LINE } from '@/lib/og';

const DEFAULT_PRIMARY_URL = 'https://manchestergents.com';
const LOCAL_FALLBACK_URL = 'http://localhost:3000';

function parseAppUrlList(raw) {
  const entries = (raw || '')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean);
  if (entries.length === 0) return [LOCAL_FALLBACK_URL];

  const validOrigins = [];
  for (const entry of entries) {
    try {
      validOrigins.push(new URL(entry).origin);
    } catch (err) {
      console.warn(`Ignoring invalid NEXT_PUBLIC_APP_URL entry: ${entry}`, err);
    }
  }
  return validOrigins.length ? validOrigins : [LOCAL_FALLBACK_URL];
}

function pickPrimaryAppUrl(urls) {
  const preferred = urls.find((url) => {
    try {
      const host = new URL(url).hostname.replace(/^www\./, '');
      return host === 'manchestergents.com';
    } catch {
      return false;
    }
  });
  const candidate = preferred || urls[0] || DEFAULT_PRIMARY_URL;
  try {
    return new URL(candidate).origin;
  } catch (err) {
    console.warn('Invalid primary NEXT_PUBLIC_APP_URL, falling back to default.', err);
    return DEFAULT_PRIMARY_URL;
  }
}

const appUrlList = parseAppUrlList(process.env.NEXT_PUBLIC_APP_URL);
const APP_URL = pickPrimaryAppUrl(appUrlList);

const headingFont = localFont({
  src: '../public/fonts/Thelorin.otf',
  variable: '--font-heading',
  display: 'swap'
});

const bodyFont = Inter({
  subsets: ['latin'],
  variable: '--font-body',
  display: 'swap'
});

export const metadata = {
  metadataBase: new URL(APP_URL),
  title: 'Manchester Gents',
  description: CLUB_LINE,
  openGraph: {
    title: 'Manchester Gents',
    description: CLUB_LINE,
    url: APP_URL,
    siteName: 'Manchester Gents',
    type: 'website',
    locale: 'en_GB',
    images: [
      {
        url: '/opengraph-image',
        width: 1200,
        height: 630,
        alt: 'Manchester Gents'
      }
    ]
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Manchester Gents',
    description: CLUB_LINE,
    images: ['/opengraph-image']
  },
  icons: {
    icon: [
      { url: '/icons/favicon.ico', type: 'image/x-icon' }
    ],
    shortcut: [
      { url: '/icons/favicon.ico', type: 'image/x-icon' }
    ],
    apple: [
      { url: '/icons/apple-touch-icon.png' },
      { url: '/icons/apple-touch-icon-57x57.png', sizes: '57x57' },
      { url: '/icons/apple-touch-icon-72x72.png', sizes: '72x72' },
      { url: '/icons/apple-touch-icon-76x76.png', sizes: '76x76' },
      { url: '/icons/apple-touch-icon-114x114.png', sizes: '114x114' },
      { url: '/icons/apple-touch-icon-120x120.png', sizes: '120x120' },
      { url: '/icons/apple-touch-icon-144x144.png', sizes: '144x144' },
      { url: '/icons/apple-touch-icon-152x152.png', sizes: '152x152' },
      { url: '/icons/apple-touch-icon-180x180.png', sizes: '180x180' }
    ]
  }
};

export default async function RootLayout({ children }) {
  // The session from the server (shared with the page through getSession's
  // cache), so the nav is right on the first paint instead of showing the
  // signed-out links until /api/auth/session answers. If reading it fails,
  // undefined (not null, which means signed out): the browser asks
  // /api/auth/session itself, so a server hiccup never looks like a sign-out
  // (components/ServiceWorker.js removes a signed-out browser's notifications).
  const session = await getSession().catch(() => undefined);
  return (
    <html lang="en-GB" className={`${headingFont.variable} ${bodyFont.variable}`} suppressHydrationWarning>
      <body>
        <SkipLink />
        {/* Before OpenInApp, so it reads the address as it arrived. */}
        <VisitCounter />
        <OpenInApp />
        <Providers session={session}>
          <EmailCheckGate>{children}</EmailCheckGate>
          {session?.whatsNew ? (
            <Suspense fallback={null}>
              <WhatsNew userId={session.user.id} step={session.whatsNew} guidelines={session.guidelinesDue} />
            </Suspense>
          ) : null}
          <ServiceWorker />
        </Providers>
      </body>
    </html>
  );
}
