// Web app manifest (/manifest.webmanifest): name, colours and icons for
// "Add to Home Screen". The native app is the main way to use it on a phone.
export default function manifest() {
  return {
    name: 'Manchester Gents',
    short_name: 'MCR Gents',
    description: 'Suited socials, good drinks, easy conversation.',
    start_url: '/',
    display: 'standalone',
    background_color: '#1c2837',
    theme_color: '#1c2837',
    icons: [
      { src: '/icons/apple-touch-icon-180x180.png', sizes: '180x180', type: 'image/png' },
      { src: '/icons/apple-touch-icon-152x152.png', sizes: '152x152', type: 'image/png' }
    ]
  };
}
