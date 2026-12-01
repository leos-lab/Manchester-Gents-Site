import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, space } from '../../theme';

// A section under a cover: a plain heading, an optional line under it, then
// its content.
export function NightBand({ title, sub, action, onAction, children, style }) {
  return (
    <View style={[styles.band, style]}>
      {title ? (
        <View style={styles.bandHead}>
          <Text style={styles.bandTitle} accessibilityRole="header">
            {title}
          </Text>
          {action ? (
            <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button">
              <Text style={styles.bandAction}>{action}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {sub ? <Text style={styles.bandSub}>{sub}</Text> : null}
      {children ? <View style={styles.bandBody}>{children}</View> : null}
    </View>
  );
}

// How the evening goes: a gold line with a time and what happens.
//   items [{ time: '7pm', text: 'Doors open' }]
export function Timeline({ items }) {
  if (!items?.length) return null;
  return (
    <View style={styles.timeline}>
      {items.map((item, i) => (
        <View key={`${item.time}-${i}`} style={[styles.tlItem, i === items.length - 1 && styles.tlLast]}>
          <View style={styles.tlDot} />
          <Text style={styles.tlTime}>{item.time}</Text>
          <Text style={styles.tlText}>{item.text}</Text>
        </View>
      ))}
    </View>
  );
}

// Facts in a dark panel with a thin gold edge; each heading in Thelorin.
//   sections [{ key, title, text, link: { label, onPress } }]
export function NightPanel({ sections }) {
  const shown = (sections || []).filter(Boolean);
  if (!shown.length) return null;
  return (
    <View style={styles.panel}>
      {shown.map((s) => (
        <View key={s.key} style={styles.panelSection}>
          <Text style={styles.panelTitle} accessibilityRole="header">
            {s.title}
          </Text>
          <Text style={styles.panelText}>
            {s.text}
            {s.link ? (
              <>
                {s.text ? ' ' : ''}
                <Text style={styles.link} onPress={s.link.onPress} accessibilityRole="link">
                  {s.link.label}
                </Text>
              </>
            ) : null}
          </Text>
        </View>
      ))}
    </View>
  );
}

// Short facts side by side on wide screens, stacked on a phone ("On the night").
//   items [{ key, title, text, link: { label, onPress } }]
export function Facts({ items, wide }) {
  const shown = (items || []).filter(Boolean);
  if (!shown.length) return null;
  return (
    <View style={[styles.facts, wide && styles.factsWide]}>
      {shown.map((f) => (
        <View key={f.key} style={[styles.fact, wide && styles.factWide]}>
          <Text style={styles.factTitle}>{f.title}</Text>
          <Text style={styles.factText}>
            {f.text}
            {f.link ? (
              <>
                {' '}
                <Text style={styles.link} onPress={f.link.onPress} accessibilityRole="link">
                  {f.link.label}
                </Text>
              </>
            ) : null}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  band: { gap: 6 },
  bandHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.md },
  bandTitle: { color: colors.text, fontSize: 22, fontWeight: '600', flexShrink: 1 },
  bandAction: { color: colors.gold, fontSize: 15, fontWeight: '600' },
  bandSub: { color: colors.textMuted, fontSize: 16, lineHeight: 23 },
  bandBody: { marginTop: space.md },
  timeline: { borderLeftWidth: 1.5, borderLeftColor: colors.gold, marginLeft: 5 },
  tlItem: { paddingLeft: 22, paddingBottom: space.lg },
  tlLast: { paddingBottom: 2 },
  tlDot: {
    position: 'absolute',
    left: -6.5,
    top: 5,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: colors.navy,
    borderWidth: 1.5,
    borderColor: colors.gold
  },
  tlTime: { color: colors.gold, fontSize: 16, fontWeight: '600' },
  tlText: { color: colors.text, fontSize: 16, lineHeight: 23 },
  panel: {
    backgroundColor: colors.navyDeep,
    borderRadius: 4,
    padding: 22,
    gap: space.lg,
    boxShadow: 'inset 0 0 0 1px rgba(255, 212, 96, 0.35)'
  },
  panelSection: { gap: 6 },
  panelTitle: { fontFamily: fonts.heading, color: colors.gold, fontSize: 28, lineHeight: 30 },
  panelText: { color: colors.textMuted, fontSize: 15, lineHeight: 23 },
  link: { color: colors.gold, fontWeight: '600' },
  facts: { gap: space.lg },
  factsWide: { flexDirection: 'row', gap: space.xl },
  fact: { gap: 4 },
  factWide: { flex: 1 },
  factTitle: { color: colors.text, fontSize: 16, fontWeight: '600' },
  factText: { color: colors.textMuted, fontSize: 15, lineHeight: 22 }
});
