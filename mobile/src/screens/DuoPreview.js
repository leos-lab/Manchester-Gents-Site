import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState } from '../components/EmptyState';
import { PaneHeader } from '../components/PaneHeader';
import { SplitView, usePane } from '../components/SplitView';
import { Gutter } from '../lib/layout';
import { useFoldToStack, useSelection, useSplit } from '../lib/duo';
import { colors, radius, space, type } from '../theme';

// Developer-only (APP_VARIANT=development, mcrgents://duo-preview): the
// list + detail layout with made-up rows, so the iPhone Duo behaviour (panes
// either side of the fold, folding pushes, unfolding brings it back, drafts
// kept) can be checked on the simulator without signing in. The real screens
// (Chats, Events, Admin > Members) use the same SplitView and hooks.

const ROWS = Array.from({ length: 30 }, (_, i) => ({ id: String(i + 1), title: `Row ${i + 1}`, subtitle: 'Sample preview text for this row' }));
const drafts = new Map();
const href = (s) => ({ pathname: '/duo-preview-item/[id]', params: { id: s.id, pane: 'preview' } });

export function DuoPreviewList() {
  const router = useRouter();
  const split = useSplit();
  const [selected, select] = useSelection('preview');
  useFoldToStack({ split, selected, href });
  const open = (id) => {
    select({ id });
    if (!split) router.push(href({ id }));
  };

  const list = (
    <Gutter>
      {(gutter) => (
        <FlatList
          style={styles.list}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={gutter}
          data={ROWS}
          keyExtractor={(r) => r.id}
          extraData={split && selected?.id}
          ListHeaderComponent={<Metrics split={split} />}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => open(item.id)}
              style={[styles.row, split && selected?.id === item.id && styles.selected]}
              accessibilityRole="button"
              accessibilityState={{ selected: split && selected?.id === item.id }}
            >
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.subtitle}>{item.subtitle}</Text>
            </Pressable>
          )}
        />
      )}
    </Gutter>
  );

  return (
    <>
      <Stack.Screen options={{ headerLargeTitle: !split }} />
      <SplitView
        split={split}
        list={list}
        detail={
          selected ? (
            <DuoPreviewDetail key={selected.id} id={selected.id} embedded />
          ) : (
            <View style={styles.empty}>
              <EmptyState symbol="rectangle.split.2x1" title="Nothing open" message="Choose a row." />
            </View>
          )
        }
      />
    </>
  );
}

export function DuoPreviewDetail({ id, embedded = false }) {
  const pane = usePane();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState(() => drafts.get(id) || '');
  const change = (value) => {
    drafts.set(id, value);
    setText(value);
  };
  return (
    <View style={styles.list}>
      {embedded ? <PaneHeader title={`Row ${id}`} /> : <Stack.Screen options={{ title: `Row ${id}` }} />}
      <KeyboardAvoidingView style={styles.list} behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={embedded && pane ? pane.top : 0}>
        <ScrollView
          style={styles.list}
          contentInsetAdjustmentBehavior={embedded ? 'never' : 'automatic'}
          contentContainerStyle={{ padding: space.lg, paddingLeft: space.lg + insets.left, paddingRight: space.lg + insets.right, gap: space.md }}
        >
          <Text style={styles.metric}>
            {embedded && pane
              ? `pane ${Math.round(pane.width)}pt wide, gap ${Math.round(pane.gap)}pt, ${pane.measured ? 'from ArrangementView' : 'even split (fallback)'}`
              : 'pushed screen'}
          </Text>
          {Array.from({ length: 24 }, (_, i) => (
            <View key={i} style={[styles.bubble, i % 3 === 2 && styles.mine]}>
              <Text style={i % 3 === 2 ? styles.mineText : styles.bubbleText}>Message {i + 1} in row {id}. Text runs to the pane’s edge.</Text>
            </View>
          ))}
        </ScrollView>
        <View style={{ paddingHorizontal: space.md, paddingLeft: space.md + insets.left, paddingRight: space.md + insets.right, paddingBottom: Math.max(insets.bottom, space.sm), paddingTop: space.xs }}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={change}
            placeholder="Draft (kept when folding)"
            placeholderTextColor={colors.textFaint}
            accessibilityLabel="Draft"
          />
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

function Metrics({ split }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return (
    <Text style={[styles.metric, { padding: space.lg }]}>
      {`window ${Math.round(width)}×${Math.round(height)}, insets L${Math.round(insets.left)} R${Math.round(insets.right)} T${Math.round(insets.top)} B${Math.round(insets.bottom)}, ${split ? 'split' : 'single'}`}
    </Text>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.navy },
  empty: { flex: 1, justifyContent: 'center', backgroundColor: colors.navy },
  row: { paddingHorizontal: space.lg, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  selected: { backgroundColor: colors.goldTint, borderLeftWidth: 3, borderLeftColor: colors.gold, paddingLeft: space.lg - 3 },
  title: { ...type.headline, color: colors.text },
  subtitle: { ...type.subhead, color: colors.textMuted },
  metric: { ...type.footnote, color: colors.gold },
  bubble: { alignSelf: 'flex-start', maxWidth: '80%', backgroundColor: colors.card, borderRadius: radius.md, borderCurve: 'continuous', padding: space.md },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.gold },
  bubbleText: { color: colors.text },
  mineText: { color: colors.navy },
  input: { ...type.callout, backgroundColor: colors.card, borderRadius: radius.pill, color: colors.text, paddingHorizontal: space.lg, paddingVertical: 10 }
});
