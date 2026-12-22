import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '../../lib/api';
import { firstPhotoCover } from '../../lib/gallery';
import { colors, fonts, radius, space, type } from '../../theme';
import { PressableScale } from '../Motion';
import { PreviewLink } from '../PreviewLink';
import { CoverImage, coverOf } from './CoverImage';

// One past night as a 3:4 cover: its name at the top in Thelorin, the date
// and how many photos at the foot. With `href` it's a link (press and hold
// for a preview of its photos on iOS); else `onPress` (`action` says what
// that does, for VoiceOver). `selected`: open beside the list.
export function Issue({ event, date, detail, width = 150, href, onPress, selected = false, action }) {
  return (
    <PreviewLink href={href}>
      <IssueCover event={event} date={date} detail={detail} width={width} selected={selected} action={action} {...(href ? null : { onPress })} />
    </PreviewLink>
  );
}

// The night's cover, or for a past night with photos and no cover, its first photo.
function useShelfCover(event) {
  const own = coverOf(event);
  const [first, setFirst] = useState(null);
  const wantsFirst = !own && event.photoCount > 0;
  useEffect(() => {
    if (!wantsFirst) return undefined;
    let live = true;
    firstPhotoCover(event.id, api.gallery).then((cover) => live && setFirst(cover));
    return () => {
      live = false;
    };
  }, [wantsFirst, event.id]);
  return own || first;
}

function IssueCover({ event, date, detail, width, selected, action = 'Open its photos', ...press }) {
  const cover = useShelfCover(event);
  const nameSize = width >= 170 ? 30 : width >= 130 ? 26 : 22;
  return (
    <PressableScale
      {...press}
      accessibilityRole="button"
      accessibilityLabel={[event.title, date, detail, action].filter(Boolean).join('. ')}
      accessibilityState={selected ? { selected: true } : undefined}
      style={[styles.issue, { width }, selected && styles.selected]}
    >
      <CoverImage cover={cover} seed={event.id} tone="issue" tall scale={0.45} />
      <Text style={[styles.name, { fontSize: nameSize, lineHeight: Math.round(nameSize * 0.98) }]} numberOfLines={3} maxFontSizeMultiplier={1.2}>
        {event.title}
      </Text>
      <View style={[styles.meta, width < SIDE_BY_SIDE && styles.metaStacked]}>
        {/* One under the other on a narrow cover, where only the shortest
            pair fits on a line: each cover in a row reads the same, and
            "79 photos" isn't cut short (L16). */}
        {date ? (
          <Text style={styles.metaText} maxFontSizeMultiplier={META_MAX_SCALE}>
            {date}
          </Text>
        ) : null}
        {detail ? (
          <Text style={styles.metaText} maxFontSizeMultiplier={META_MAX_SCALE}>
            {detail}
          </Text>
        ) : null}
      </View>
    </PressableScale>
  );
}

// Past nights as a shelf of covers. `layout`: 'row' scrolls sideways (bleeding
// to the screen edges inside `gutter`), 'grid' wraps into columns.
//   items    [{ event, date, detail }]
//   hrefFor  (event) => where a cover opens (a link with a preview), or
//   onOpen   (event) => what a tap does (`openLabel` says what, for VoiceOver)
//   selectedId  the night open beside the list, if any
export function CoverShelf({ items, onOpen, openLabel, hrefFor, selectedId, layout = 'row', width, columns = 3, gutter }) {
  const press = (event) => (hrefFor ? { href: hrefFor(event) } : { onPress: () => onOpen?.(event), action: openLabel, selected: selectedId === event.id });
  if (!items?.length) return null;
  if (layout === 'grid') {
    const gap = space.md;
    const issueWidth = Math.floor((width - gap * (columns - 1)) / columns);
    return (
      <View style={[styles.grid, { gap }]}>
        {items.map((item) => (
          <Issue key={item.event.id} {...item} width={issueWidth} {...press(item.event)} />
        ))}
      </View>
    );
  }
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={gutter ? { marginLeft: -gutter.paddingLeft, marginRight: -gutter.paddingRight } : null}
      contentContainerStyle={[styles.row, gutter]}
    >
      {items.map((item) => (
        <Issue key={item.event.id} {...item} width={width || 148} {...press(item.event)} />
      ))}
    </ScrollView>
  );
}

// The date and photo count are small print on the cover; past this they
// covered the photo.
export const META_MAX_SCALE = 1.6;
// A cover this wide has room for the date and the photo count on one line.
const SIDE_BY_SIDE = 170;

const styles = StyleSheet.create({
  issue: { aspectRatio: 3 / 4, borderRadius: radius.xs, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.navyDeep },
  selected: { boxShadow: `inset 0 0 0 2px ${colors.gold}` },
  name: { position: 'absolute', top: space.md, left: space.md, right: space.md, fontFamily: fonts.heading, color: colors.gold },
  meta: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: space.sm
  },
  metaStacked: { flexDirection: 'column', flexWrap: 'nowrap', justifyContent: 'flex-start' },
  metaText: { ...type.caption, color: colors.text },
  row: { gap: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap' }
});
