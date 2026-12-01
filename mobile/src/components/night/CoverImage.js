import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { bokehBackground } from '../../lib/bokeh';
import { coverFor } from '../../lib/cover';
import { tones } from '../../theme';

// The scrims laid over a cover so words read on it (src/theme.js `tones`):
// a list of layers, drawn in order. `cover` has a wide form, with navy
// behind the words on the left, and a narrow one (src/theme.js).
export const TONES = {
  cover: { wide: [tones.flat, tones.cover, tones.coverSide], narrow: [tones.coverNarrow] },
  band: [tones.band, tones.bandSide],
  strip: [tones.strip],
  issue: [tones.issue],
  banner: [tones.banner],
  none: null
};

// From this width the words sit on the left of a wide canvas, so the cover
// gets the website's side shading (Cover.module.css: wider than a phone).
export const WIDE_COVER = 560;

// A night's cover: one passed in (from the API), else the one the night
// carries (src/lib/useNights.js sets `event.cover`, chosen as the website
// does), else its own coverImageUrl. Null draws the placeholder.
export function coverOf(event, cover) {
  if (cover?.url) return cover;
  if (event?.cover?.url) return event.cover;
  return coverFor(event);
}

const position = (p) => (p ? { left: `${p.x}%`, top: `${p.y}%` } : 'center');

const isColour = (layer) => !layer.includes('gradient(');

// A night's picture filling its parent: the cover photo, cropped around its
// focus point (`tall` uses the phone crop's focus when there is one) and
// toned navy and gold as the website tones it, or the night-time
// placeholder. Then the scrims for the words on top.
//   cover  from coverOf()
//   seed   the event id, so a night keeps the same placeholder
//   scale  the placeholder's light size (1 = a full-width cover)
//   side   the words sit on the left of a wide canvas: the wide scrims, with
//          side shading. Left out, a `cover` measures itself and uses them
//          from WIDE_COVER points across.
export function CoverImage({ cover, seed, tone = 'cover', tall = false, scale = 1, side, style }) {
  const scrim = TONES[tone];
  const measures = Boolean(scrim) && !Array.isArray(scrim) && side === undefined;
  const [width, setWidth] = useState(0);
  const wide = side ?? width >= WIDE_COVER;
  const layers = scrim ? (Array.isArray(scrim) ? scrim : wide ? scrim.wide : scrim.narrow) : [];
  return (
    <View
      style={[StyleSheet.absoluteFill, styles.isolate, style]}
      pointerEvents="none"
      onLayout={measures ? (e) => setWidth(Math.round(e.nativeEvent.layout.width)) : undefined}
    >
      {cover?.url ? (
        <>
          {/* Toning: a little less colour and light in the photo, navy
              multiplied into its shadows, a touch of gold in its highlights. */}
          <View style={[StyleSheet.absoluteFill, styles.photo]}>
            <Image
              source={{ uri: cover.url }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              contentPosition={position((tall && cover.mobileFocus) || cover.focus)}
              transition={250}
              accessibilityIgnoresInvertColors
            />
          </View>
          <View style={[StyleSheet.absoluteFill, styles.shade]} />
          <View style={[StyleSheet.absoluteFill, styles.glow]} />
        </>
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundImage: bokehBackground(seed, scale) }]} />
      )}
      {layers.map((layer, i) => (
        <View key={i} style={[StyleSheet.absoluteFill, isColour(layer) ? { backgroundColor: layer } : { backgroundImage: layer }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // The blend layers mix with the photo only, not with what's behind the cover.
  isolate: { isolation: 'isolate', overflow: 'hidden' },
  photo: { filter: tones.photoFilter },
  shade: { backgroundColor: tones.shade.color, mixBlendMode: tones.shade.blend, opacity: tones.shade.opacity },
  glow: { backgroundImage: tones.glow.image, mixBlendMode: tones.glow.blend, opacity: tones.glow.opacity }
});
