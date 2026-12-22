// Web app manifest (/manifest.webmanifest): name, colours and icons for
// "Add to Home Screen". The native app is the main way to use it on a phone.
import { CLUB_LINE } from '@/lib/og';

export default function manifest() {
  return {
    // The app's identity, so a Home Screen copy stays the same app if start_url changes.
    id: '/',
    name: 'Manchester Gents',
    short_name: 'MCR Gents',
    description: CLUB_LINE,
    start_url: '/',
    display: 'standalone',
    background_color: '#1c2837',
    theme_color: '#1c2837',
    // 192 and 512 are what Chrome and Android need to install it (from
    // mobile/assets/images/icon.png, the app's icon: the same mark).
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/apple-touch-icon-180x180.png', sizes: '180x180', type: 'image/png' },
      { src: '/icons/apple-touch-icon-152x152.png', sizes: '152x152', type: 'image/png' }
    ]
  };
}
