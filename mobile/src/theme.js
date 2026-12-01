// Manchester Gents design tokens (matches the website's globals.css). Every
// colour, type size, space and corner the app draws comes from here; screens
// use them through components (ThemedText, Button, …) or StyleSheets.
// The app is dark-only (userInterfaceStyle: 'dark'), so colours are fixed
// values rather than platform semantic colours.

// Brand: navy #1c2837, deeper #141d29, gold #ffd460, cream #f7f4ed, steel #2d4059.
const cream = (alpha) => `rgba(247, 244, 237, ${alpha})`;
const navyDeepA = (alpha) => `rgba(20, 29, 41, ${alpha})`;
const goldA = (alpha) => `rgba(255, 212, 96, ${alpha})`;

export const colors = {
  navy: '#1c2837',
  navyDeep: '#141d29',
  steel: '#2d4059',
  slate: '#3e587b',
  gold: '#ffd460',
  goldSoft: '#ffe293',
  amber: '#ffc62d',
  cream: '#f7f4ed',
  black: '#000000',
  white: '#ffffff',

  // Text on navy. textFaint is the faintest text allowed: about 4.6:1 on navy
  // (WCAG AA for small text), so timestamps and placeholders stay readable.
  text: '#f7f4ed',
  textSoft: cream(0.78), // the line under a big sentence
  textMuted: cream(0.66),
  textFaint: cream(0.62),

  // Surfaces and lines.
  card: 'rgba(255, 255, 255, 0.07)',
  cardPressed: 'rgba(255, 255, 255, 0.12)',
  placeholder: 'rgba(255, 255, 255, 0.08)', // loading shapes
  border: 'rgba(255, 255, 255, 0.12)',
  hairline: cream(0.14), // section rules, plain strips
  hairlineFaint: cream(0.08), // rows inside a section
  outline: cream(0.55), // the second button on a cover
  scrim: navyDeepA(0.7), // a label over a photo
  photoScrim: 'rgba(0, 0, 0, 0.55)', // buttons over a full-screen photo
  dim: navyDeepA(0.25), // a photo behind words on a card

  // Gold accents.
  goldEdge: goldA(0.35), // panels' thin gold edge
  goldRing: goldA(0.25), // portraits
  goldWash: goldA(0.16), // gold chips
  goldTint: goldA(0.1), // the item open beside a list

  // States.
  danger: '#ff6b6b',
  dangerSoft: '#f2b8a8', // destructive text links on navy
  dangerFill: 'rgba(255, 107, 107, 0.14)',
  success: '#6fd39b',
  successWash: 'rgba(111, 211, 155, 0.16)',

  // Chat.
  bubbleMine: '#ffd460',
  bubbleMineText: '#1c2837',
  bubbleMineMeta: 'rgba(28, 40, 55, 0.6)',
  bubbleTheirs: 'rgba(255, 255, 255, 0.09)',

  // Glass and header tint (iPhone Duo inner display and outer rail alike).
  headerTint: '#1c2837',
  glassFallback: 'rgba(28, 40, 55, 0.92)'
};

// Cover tones: what lies over a night's photo so words read on it, and so
// every cover is toned navy and gold (documentation/mockups/tonight-and-cover.html).
// `wash` and `glow` blend into the photo itself (mixBlendMode); the gradients
// are scrims for the words.
export const tones = {
  // Blended into every cover photo: navy takes the colour out of bright
  // lamps and white jackets, gold warms the highlights.
  wash: { color: colors.navy, blend: 'color', opacity: 0.5 },
  glow: { color: colors.gold, blend: 'soft-light', opacity: 0.22 },
  dim: navyDeepA(0.28),
  // A full-width cover: darker at the top for the bars, then the words'
  // side and foot, fading into the page's navy at the bottom.
  cover: `linear-gradient(180deg, ${navyDeepA(0.6)} 0%, ${navyDeepA(0.12)} 32%, ${navyDeepA(0.86)} 76%, ${colors.navy} 100%)`,
  coverSide: `linear-gradient(90deg, ${navyDeepA(0.55)} 0%, ${navyDeepA(0.15)} 60%, transparent 100%)`,
  // A short band at the top of a page (gallery, profile, sign-in).
  band: `linear-gradient(180deg, ${navyDeepA(0.6)} 0%, ${navyDeepA(0.2)} 40%, ${colors.navy} 100%)`,
  // A strip in a list: the name on the left, the status on the right.
  strip: `linear-gradient(90deg, ${navyDeepA(0.9)} 0%, ${navyDeepA(0.35)} 55%, ${navyDeepA(0.75)} 100%)`,
  // A 3:4 cover on the shelf: the name at the top, the date at the bottom.
  issue: `linear-gradient(180deg, ${navyDeepA(0.45)} 0%, ${navyDeepA(0.1)} 35%, ${navyDeepA(0.85)} 100%)`,
  // The chat's "Tonight" banner.
  banner: `linear-gradient(90deg, ${navyDeepA(0.88)} 0%, ${navyDeepA(0.4)} 100%)`,
  // Behind the bars once a full-bleed page scrolls (Home, Profile).
  scrollEdge: `linear-gradient(180deg, ${colors.navy} 0%, ${navyDeepA(0.85)} 55%, ${navyDeepA(0)} 100%)`
};

// The members wall's portrait placeholders (documentation/mockups): a soft
// head-and-shoulders glow on navy, picked per member.
export const portraitGlows = [
  'radial-gradient(26% 22% at 50% 38%, rgba(214,196,176,0.34), transparent 72%), radial-gradient(75% 42% at 50% 104%, rgba(118,134,162,0.5), transparent 72%), radial-gradient(55% 45% at 22% 12%, rgba(255,205,110,0.2), transparent 70%), linear-gradient(170deg, #3f506b, #1b2535)',
  'radial-gradient(26% 22% at 46% 37%, rgba(200,180,170,0.3), transparent 72%), radial-gradient(75% 42% at 46% 104%, rgba(104,112,134,0.55), transparent 72%), radial-gradient(50% 40% at 82% 18%, rgba(255,190,110,0.2), transparent 70%), linear-gradient(190deg, #4a5064, #1d2433)',
  'radial-gradient(26% 22% at 54% 40%, rgba(190,196,210,0.3), transparent 72%), radial-gradient(75% 42% at 54% 104%, rgba(92,110,140,0.5), transparent 72%), radial-gradient(50% 40% at 12% 70%, rgba(200,215,255,0.14), transparent 70%), linear-gradient(150deg, #384a64, #182131)',
  'radial-gradient(26% 22% at 50% 39%, rgba(220,200,170,0.32), transparent 72%), radial-gradient(75% 42% at 50% 104%, rgba(120,126,146,0.5), transparent 72%), radial-gradient(60% 45% at 72% 8%, rgba(255,212,96,0.2), transparent 70%), linear-gradient(175deg, #465269, #1c2433)'
];

export const fonts = {
  heading: 'Thelorin', // night names, the wordmark and the big sentences only
  body: undefined // system font (SF Pro / Roboto)
};

// Type ramp (Apple's text styles). Sizes, weights and line heights only:
// colour comes from the component (ThemedText's `tone`), so a style can
// spread a step and still set its own colour.
//   display*  Thelorin, for night names, the wordmark and the big sentences
//   the rest  the system font, for everything else
export const type = {
  displayS: { fontFamily: fonts.heading, fontSize: 28, lineHeight: 30 },
  displayM: { fontFamily: fonts.heading, fontSize: 34, lineHeight: 36 },
  displayL: { fontFamily: fonts.heading, fontSize: 44, lineHeight: 46 },
  title1: { fontSize: 28, lineHeight: 34, fontWeight: '600' },
  title2: { fontSize: 22, lineHeight: 28, fontWeight: '600' },
  title3: { fontSize: 20, lineHeight: 25, fontWeight: '600' },
  lede: { fontSize: 19, lineHeight: 28, fontWeight: '400' },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 24, fontWeight: '400' },
  callout: { fontSize: 16, lineHeight: 23, fontWeight: '400' },
  subhead: { fontSize: 15, lineHeight: 21, fontWeight: '400' },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400' },
  caption2: { fontSize: 11, lineHeight: 13, fontWeight: '400' }
};

// Thelorin sentences grow with Dynamic Type only this far, so a cover's
// words still fit at accessibility sizes; body text scales fully.
export const DISPLAY_MAX_SCALE = 1.4;

// Space, on a 4pt grid. `lgx` (20) and the gutters recur across screens.
export const space = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  lgx: 20,
  xl: 24,
  xxl: 32,
  xxxl: 40,
  gutter: 22, // a screen's side padding on a phone
  gutterWide: 40 // and on a wide window
};

// Corners. Pair every one but `pill` with borderCurve: 'continuous' (iOS's
// squircle); circles use size / 2.
export const radius = { xxs: 2, xs: 4, sm: 10, md: 16, lg: 24, pill: 999 };

// Shadows as boxShadow strings (no legacy shadow props).
export const shadows = {
  goldEdge: `inset 0 0 0 1px ${colors.goldEdge}`,
  goldRing: `0 0 0 1px ${colors.goldRing}`,
  hairline: `inset 0 0 0 1px ${colors.hairline}`,
  hairlineFaint: `inset 0 0 0 1px ${colors.hairlineFaint}`,
  outline: `inset 0 0 0 1.5px ${colors.outline}`
};

// Durations (ms) and the strong ease-out curve's control points
// (Easing.bezier(...motion.easeOut) in Reanimated).
export const motion = { fast: 150, base: 250, slow: 400, easeOut: [0.23, 1, 0.32, 1] };

// Content never stretches edge-to-edge on wide windows (iPhone Duo open, iPad).
export const MAX_CONTENT_WIDTH = 720;
// Windows at least this wide get more columns (galleries, admin lists).
export const WIDE_BREAKPOINT = 700;
