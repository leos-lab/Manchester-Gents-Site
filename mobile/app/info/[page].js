import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../../src/lib/alert';
import { SheetBack } from '../../src/components/HeaderBack';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { api } from '../../src/lib/api';
import { useAuth } from '../../src/context/AuthContext';
import { useContent } from '../../src/lib/content';
import { guidelinesAgreed } from '../../src/lib/format';
import { shortGuidelines } from '../../src/lib/shortGuidelines';
import { useSheetPadding } from '../../src/lib/layout';
import { Button } from '../../src/components/Button';
import { EmptyState } from '../../src/components/EmptyState';
import { FullGuidelinesLink } from '../../src/components/FullGuidelinesLink';
import { ShortGuidelines } from '../../src/components/ShortGuidelines';
import { colors, radius, space, type } from '../../src/theme';

// Community guidelines (the short version and the full ones), privacy policy and
// photography notice, from the same copy the website uses (/api/v1/content). A
// member who hasn't agreed to the guidelines as they are now does it at the end
// of the short version, and nowhere else in the app: the question over
// everything until then (app/whats-new.js), their profile and saying they're
// coming to a night all lead here. Going back never counts as agreeing.
//   section  opens at that section (its id), if this copy has it
export default function InfoPage() {
  const { page, section: openAt } = useLocalSearchParams();
  const scroller = useRef(null);
  const router = useRouter();
  const { user, signedIn, updateUser } = useAuth();
  const gutter = useSheetPadding(space.xl);
  const { content, error, retry } = useContent();
  const [saving, setSaving] = useState(false);

  const agree = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const { me } = await api.updateMe({ acceptTerms: true });
      await updateUser(me);
      router.back();
    } catch (e) {
      Alert.alert('Couldn’t save', e.message);
      setSaving(false);
    }
  };

  if (!content) {
    return (
      <>
        <SheetBack />
        <View style={[styles.screen, styles.center]}>
          {error ? (
            <EmptyState symbol="wifi.exclamationmark" title="Can’t load this page" message={error}>
              <Button title="Try again" variant="secondary" onPress={retry} />
            </EmptyState>
          ) : (
            <ActivityIndicator color={colors.gold} />
          )}
        </View>
      </>
    );
  }

  const { title, intro, short, items, sections, paragraphs, footer } = describe(page, content);
  const asks = Boolean(short) && signedIn && user?.termsAgreed === false;
  return (
    <>
      <Stack.Screen options={{ title }} />
      {/* A visible way to close it, besides the grabber (L7). */}
      <SheetBack />
      <ScrollView ref={scroller} style={styles.screen} contentContainerStyle={[styles.content, gutter]}>
        {intro ? <Text style={styles.intro}>{intro}</Text> : null}
        {short ? <ShortGuidelines short={short} asks={asks} /> : null}
        {short && signedIn && user?.termsAgreed ? <Text style={styles.intro}>{guidelinesAgreed(user)}</Text> : null}
        {items ? <FullGuidelinesLink style={styles.full} /> : null}
        {items?.map((item) => (
          <View key={item.key} style={styles.item}>
            <Text style={styles.itemTitle}>{item.title}</Text>
            <Text style={styles.text}>{item.description}</Text>
          </View>
        ))}
        {sections?.map((section) => (
          <PolicySection
            key={section.id || section.title}
            section={section}
            onLayout={
              openAt && section.id === openAt
                ? ({ nativeEvent }) => scroller.current?.scrollTo({ y: nativeEvent.layout.y - space.lg, animated: false })
                : undefined
            }
          />
        ))}
        {paragraphs?.map((text) => (
          <Text key={text} style={styles.text}>
            {text}
          </Text>
        ))}
        {footer}
        {asks ? <Button title="I agree" onPress={agree} loading={saving} /> : null}
      </ScrollView>
    </>
  );
}

// The privacy policy with its headings, lists and table, as on the website
// (L8). Older API replies only had `paragraphs`. A part missing from the
// reply shows a short line rather than crashing the sheet.
const MISSING = ['This page isn’t available right now. Please try again later.'];

function describe(page, content) {
  if (page === 'privacy') {
    const { title = 'Privacy policy', sections, paragraphs, updated } = content.privacy || {};
    if (!sections?.length) return { title, paragraphs: paragraphs?.length ? paragraphs : MISSING };
    return { title, intro: updated ? `Last updated ${updated}.` : null, sections };
  }
  if (page === 'photography') {
    const { title = 'Photography notice', paragraphs, contact } = content.photographyNotice || {};
    const email = contact?.email || 'hello@manchestergents.com';
    return {
      title,
      paragraphs: paragraphs?.length ? paragraphs : MISSING,
      footer: (
        <Text style={styles.text}>
          Questions? Email{' '}
          <Text style={styles.link} onPress={() => Linking.openURL(`mailto:${email}`).catch(() => {})} accessibilityRole="link">
            {email}
          </Text>
          .
        </Text>
      )
    };
  }
  const title = 'Community guidelines';
  if (page === 'guidelines-short') {
    const short = shortGuidelines(content);
    return { title, short, paragraphs: short ? null : MISSING };
  }
  if (content.guidelinesSections?.length) {
    return { title, intro: 'How we look after each other, at the nights and in the chats. Every member agrees to these when they join.', sections: content.guidelinesSections };
  }
  // A website from before it sent them in full: the short list, and a link.
  const items = content.guidelines?.length ? content.guidelines : null;
  return { title, intro: 'Every member agrees to these when they join. They keep Manchester Gents a safe, welcoming space.', items, paragraphs: items ? null : MISSING };
}

// Email addresses in a line of text, as links.
const EMAIL = /([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/;
const withEmailLinks = (text) =>
  text.split(EMAIL).map((part, i) =>
    i % 2 ? (
      <Text key={i} style={styles.link} onPress={() => Linking.openURL(`mailto:${part}`).catch(() => {})} accessibilityRole="link">
        {part}
      </Text>
    ) : (
      part
    )
  );

// One section: a heading, then paragraphs, bulleted lists ({ list: [{ lead,
// text } | string] }) and two-column tables ({ table: { columns, rows } }).
function PolicySection({ section, onLayout }) {
  return (
    <View style={styles.section} onLayout={onLayout}>
      <Text style={styles.heading} accessibilityRole="header">
        {section.title}
      </Text>
      {(section.body || []).map((block, i) => {
        if (typeof block === 'string') {
          return (
            <Text key={i} style={styles.text}>
              {withEmailLinks(block)}
            </Text>
          );
        }
        if (block?.list) {
          return (
            <View key={i} style={styles.list}>
              {block.list.map((item, j) => (
                <View key={j} style={styles.bullet}>
                  <Text style={styles.text} accessibilityElementsHidden importantForAccessibility="no">
                    •
                  </Text>
                  <Text style={[styles.text, styles.flex]}>
                    {typeof item === 'string' ? (
                      withEmailLinks(item)
                    ) : (
                      <>
                        <Text style={styles.lead}>{item.lead}</Text>
                        {item.text ? withEmailLinks(`: ${item.text}`) : null}
                      </>
                    )}
                  </Text>
                </View>
              ))}
            </View>
          );
        }
        if (block?.table) {
          const [first, second] = block.table.columns || [];
          return (
            <View key={i} style={styles.table}>
              {(block.table.rows || []).map(([what, howLong], j) => (
                <View key={j} style={[styles.tableRow, j > 0 && styles.tableRule]}>
                  <Text style={styles.lead} accessibilityLabel={first ? `${first}: ${what}` : undefined}>
                    {what}
                  </Text>
                  <Text style={styles.text} accessibilityLabel={second ? `${second}: ${howLong}` : undefined}>
                    {howLong}
                  </Text>
                </View>
              ))}
            </View>
          );
        }
        return null;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.md, marginTop: space.sm },
  heading: { ...type.title3, color: colors.text, fontWeight: '600' },
  list: { gap: space.sm },
  bullet: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
  lead: { ...type.callout, color: colors.text, fontWeight: '600', lineHeight: 24 },
  table: { backgroundColor: colors.card, borderRadius: radius.md, borderCurve: 'continuous', paddingHorizontal: space.lg },
  tableRow: { paddingVertical: space.md, gap: space.xxs },
  tableRule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  screen: { flex: 1, backgroundColor: colors.navy },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { padding: space.xl, gap: space.lg, paddingBottom: space.xxl },
  // Close under the line it follows, with room to tap.
  full: { marginTop: -space.md },
  intro: { ...type.callout, color: colors.textMuted, lineHeight: 23 },
  item: { backgroundColor: colors.card, borderRadius: radius.md, borderCurve: 'continuous', padding: space.lg, gap: space.xs },
  itemTitle: { ...type.lede, color: colors.text, fontWeight: '600' },
  text: { ...type.callout, color: colors.text, lineHeight: 24 },
  link: { color: colors.gold, fontWeight: '600' }
});
