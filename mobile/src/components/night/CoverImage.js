import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { bokehBackground } from '../../lib/bokeh';

// Tones laid over a cover so words read on it (the mock-up's gradients).
export const TONES = {
  // A full-width cover: darker at the top for the bars, clear in the middle,
  // fading into the page's navy at the bottom where the sentence sits.
  cover: 'linear-gradient(180deg, rgba(20, 29, 41, 0.55) 0%, rgba(20, 29, 41, 0.05) 35%, rgba(20, 29, 41, 0.85) 78%, #1c2837 100%)',
  // A short band at the top of a page (gallery, profile).
  band: 'linear-gradient(180deg, rgba(20, 29, 41, 0.55) 0%, rgba(20, 29, 41, 0.1) 40%, #1c2837 100%)',
  // A strip in a list: the name on the left, the status on the right.
  strip: 'linear-gradient(90deg, rgba(20, 29, 41, 0.88) 0%, rgba(20, 29, 41, 0.3) 55%, rgba(20, 29, 41, 0.7) 100%)',
  // A 3:4 cover on the shelf: the name at the top, the date at the bottom.
  issue: 'linear-gradient(180deg, rgba(20, 29, 41, 0.35) 0%, transparent 35%, rgba(20, 29, 41, 0.75) 100%)',
  // The chat's "Tonight" banner.
  banner: 'linear-gradient(90deg, rgba(20, 29, 41, 0.85) 0%, rgba(20, 29, 41, 0.35) 100%)',
  none: null
};

// { url, focus, mobileFocus } for a night: a cover from the API
// (/api/v1/me/chat-nights) or the event's own coverImageUrl and coverFocus.
export function coverOf(event, cover) {
  if (cover?.url) return cover;
  if (!event?.coverImageUrl) return null;
  const f = event.coverFocus;
  const point = (p) => (p && typeof p.x === 'number' && typeof p.y === 'number' ? { x: p.x, y: p.y } : null);
  return { url: event.coverImageUrl, focus: point(f), mobileFocus: point(f?.mobile) };
}

const position = (p) => (p ? { left: `${p.x}%`, top: `${p.y}%` } : 'center');

// A night's picture filling its parent: the cover photo, cropped around its
// focus point (`tall` uses the phone crop's focus when there is one), or the
// night-time placeholder. Then the tone on top.
//   cover  from coverOf()
//   seed   the event id, so a night keeps the same placeholder
//   scale  the placeholder's light size (1 = a full-width cover)
export function CoverImage({ cover, seed, tone = 'cover', tall = false, scale = 1, style }) {
  const gradient = TONES[tone];
  return (
    <View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      {cover?.url ? (
        <Image
          source={{ uri: cover.url }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          contentPosition={position((tall && cover.mobileFocus) || cover.focus)}
          transition={250}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundImage: bokehBackground(seed, scale) }]} />
      )}
      {gradient ? <View style={[StyleSheet.absoluteFill, { backgroundImage: gradient }]} /> : null}
    </View>
  );
}
