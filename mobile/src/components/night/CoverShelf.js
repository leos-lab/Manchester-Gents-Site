import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, space } from '../../theme';
import { PressableScale } from '../Motion';
import { CoverImage, coverOf } from './CoverImage';

// One past night as a 3:4 cover: its name at the top in Thelorin, the date
// and how many photos at the foot.
export function Issue({ event, date, detail, width = 150, onPress }) {
  const nameSize = width >= 170 ? 30 : width >= 130 ? 26 : 22;
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[event.title, date, detail, 'Open its photos'].filter(Boolean).join('. ')}
      style={[styles.issue, { width }]}
    >
      <CoverImage cover={coverOf(event)} seed={event.id} tone="issue" tall scale={0.45} />
      <Text style={[styles.name, { fontSize: nameSize, lineHeight: Math.round(nameSize * 0.98) }]} numberOfLines={3}>
        {event.title}
      </Text>
      <View style={styles.meta}>
        {date ? <Text style={styles.metaText}>{date}</Text> : null}
        {detail ? <Text style={[styles.metaText, styles.metaRight]} numberOfLines={1}>{detail}</Text> : null}
      </View>
    </PressableScale>
  );
}

// Past nights as a shelf of covers. `layout`: 'row' scrolls sideways (bleeding
// to the screen edges inside `gutter`), 'grid' wraps into columns.
//   items  [{ event, date, detail }]
export function CoverShelf({ items, onOpen, layout = 'row', width, columns = 3, gutter }) {
  if (!items?.length) return null;
  if (layout === 'grid') {
    const gap = space.md;
    const issueWidth = Math.floor((width - gap * (columns - 1)) / columns);
    return (
      <View style={[styles.grid, { gap }]}>
        {items.map((item) => (
          <Issue key={item.event.id} {...item} width={issueWidth} onPress={() => onOpen(item.event)} />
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
        <Issue key={item.event.id} {...item} width={width || 148} onPress={() => onOpen(item.event)} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  issue: { aspectRatio: 3 / 4, borderRadius: 3, overflow: 'hidden', backgroundColor: colors.navyDeep },
  name: { position: 'absolute', top: 12, left: 12, right: 12, fontFamily: fonts.heading, color: colors.gold },
  meta: { position: 'absolute', left: 12, right: 12, bottom: 10, flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  metaText: { color: colors.text, fontSize: 12.5 },
  metaRight: { flexShrink: 1, textAlign: 'right' },
  row: { gap: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap' }
});
