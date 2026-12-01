import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { bokehBackground } from '../../lib/bokeh';
import { coverFor } from '../../lib/cover';
import { tones } from '../../theme';

// The scrims laid over a cover so words read on it (src/theme.js `tones`).
export const TONES = {
  cover: tones.cover,
  band: tones.band,
  strip: tones.strip,
  issue: tones.issue,
  banner: tones.banner,
  none: null
};

// A night's cover: one passed in (from the API), else the one the night
// carries (src/lib/useNights.js sets `event.cover`, chosen as the website
// does), else its own coverImageUrl. Null draws the placeholder.
export function coverOf(event, cover) {
  if (cover?.url) return cover;
  if (event?.cover?.url) return event.cover;
  return coverFor(event);
}

const position = (p) => (p ? { left: `${p.x}%`, top: `${p.y}%` } : 'center');

// A night's picture filling its parent: the cover photo, cropped around its
// focus point (`tall` uses the phone crop's focus when there is one) and
// toned navy and gold like every cover in the design, or the night-time
// placeholder. Then the scrim for the words on top.
//   cover  from coverOf()
//   seed   the event id, so a night keeps the same placeholder
//   scale  the placeholder's light size (1 = a full-width cover)
//   side   also darken the left, where the words sit on a wide cover
export function CoverImage({ cover, seed, tone = 'cover', tall = false, scale = 1, side = false, style }) {
  const gradient = TONES[tone];
  return (
    <View style={[StyleSheet.absoluteFill, styles.isolate, style]} pointerEvents="none">
      {cover?.url ? (
        <>
          <Image
            source={{ uri: cover.url }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition={position((tall && cover.mobileFocus) || cover.focus)}
            transition={250}
            accessibilityIgnoresInvertColors
          />
          {/* Toning: navy takes the colour out of bright lamps and white
              jackets, gold warms what's left, then the whole photo dims. */}
          <View style={[StyleSheet.absoluteFill, styles.wash]} />
          <View style={[StyleSheet.absoluteFill, styles.glow]} />
          <View style={[StyleSheet.absoluteFill, styles.dim]} />
        </>
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundImage: bokehBackground(seed, scale) }]} />
      )}
      {side ? <View style={[StyleSheet.absoluteFill, { backgroundImage: tones.coverSide }]} /> : null}
      {gradient ? <View style={[StyleSheet.absoluteFill, { backgroundImage: gradient }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // The blend layers mix with the photo only, not with what's behind the cover.
  isolate: { isolation: 'isolate', overflow: 'hidden' },
  wash: { backgroundColor: tones.wash.color, mixBlendMode: tones.wash.blend, opacity: tones.wash.opacity },
  glow: { backgroundColor: tones.glow.color, mixBlendMode: tones.glow.blend, opacity: tones.glow.opacity },
  dim: { backgroundColor: tones.dim }
});
