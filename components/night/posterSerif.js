import localFont from 'next/font/local';

// The coming-soon poster's serif, for a night's one-liner. Not preloaded: most
// pages have no one-liner.
export const posterSerif = localFont({
  src: '../../app/coming-soon/fonts/PlayfairDisplay-latin.woff2',
  weight: '500',
  display: 'swap',
  preload: false,
  adjustFontFallback: 'Times New Roman'
});
