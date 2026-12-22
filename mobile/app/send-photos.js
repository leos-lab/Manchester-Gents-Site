import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import Animated, { interpolate, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { answerPhotos, photosAsked } from '../src/lib/photoPreview';
import { caretGuesses, changeDraft, EMPTY_DRAFT, trimDraft } from '../src/lib/mentions';
import { MAX_BODY } from '../src/lib/replies';
import { Icon } from '../src/components/Icon';
import { KeyboardRoom } from '../src/components/KeyboardRoom';
import { HEADER_MAX_SCALE } from '../src/components/PaneHeader';
import { colors, MAX_CONTENT_WIDTH, radius, shadows, space, type } from '../src/theme';

const THUMB = 52;

// Photos picked for a chat, before they're sent: swipe between them, take
// any out, and write one caption for them all (it starts as whatever was in
// the message box, which keeps it if this is closed). The chat opens it and
// waits for the answer (src/lib/photoPreview.js).
export default function SendPhotos() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [asked] = useState(photosAsked);
  const [photos, setPhotos] = useState(asked?.assets || []);
  const [current, setCurrent] = useState(0);
  const [draft, setDraft] = useState(asked?.draft || EMPTY_DRAFT);
  const selection = useRef({ start: draft.text.length, end: draft.text.length });
  // The pages fill the space over the caption, whatever that is on this
  // window (an iPhone Duo folds, the keyboard comes up).
  const [page, setPage] = useState(null);
  const pagesRef = useRef(null);
  const answered = useRef(false);

  // Closed any way at all, the chat gets "no".
  useEffect(() => () => !answered.current && answerPhotos(null), []);
  // Nothing was asked (the app restarted here).
  useEffect(() => {
    if (!asked) router.back();
  }, [asked, router]);

  const send = () => {
    if (answered.current || !photos.length) return;
    answered.current = true;
    answerPhotos({ assets: photos, ...trimDraft(draft) });
    router.back();
  };

  const show = (index) => {
    setCurrent(index);
    pagesRef.current?.scrollToIndex({ index, animated: false });
  };

  const remove = () => {
    if (photos.length === 1) return router.back();
    const next = photos.filter((_, i) => i !== current);
    setPhotos(next);
    setCurrent(Math.min(current, next.length - 1));
  };

  const onChangeText = (value) => {
    const next = changeDraft(draft, value, caretGuesses(selection.current, draft.text, value));
    setDraft({ text: next.text, mentions: next.mentions });
  };

  // The home indicator's space is under the keyboard while it's up.
  const keyboard = useReanimatedKeyboardAnimation();
  const resting = useSharedValue(Math.max(insets.bottom, space.md));
  useEffect(() => {
    resting.set(Math.max(insets.bottom, space.md));
  }, [insets.bottom, resting]);
  const footPadding = useAnimatedStyle(() => ({ paddingBottom: interpolate(keyboard.progress.get(), [0, 1], [resting.get(), space.sm]) }));

  const several = photos.length > 1;
  const words = several ? `${current + 1} of ${photos.length}` : 'Photo';
  const sides = { paddingLeft: insets.left + space.md, paddingRight: insets.right + space.md };

  return (
    <KeyboardRoom style={styles.screen}>
      <Stack.Screen options={{ title: several ? 'Send photos' : 'Send photo' }} />
      <View style={[styles.top, sides, { paddingTop: insets.top + space.sm }]}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.round} accessibilityRole="button" accessibilityLabel="Close without sending">
          <Icon name="xmark" size={18} color={colors.text} />
        </Pressable>
        <View style={styles.titles}>
          <Text style={styles.count} maxFontSizeMultiplier={HEADER_MAX_SCALE} accessibilityRole="header">
            {words}
          </Text>
          {asked?.to ? (
            <Text style={styles.to} numberOfLines={1} maxFontSizeMultiplier={HEADER_MAX_SCALE}>
              To {asked.to}
            </Text>
          ) : null}
        </View>
        <Pressable onPress={remove} hitSlop={8} style={styles.round} accessibilityRole="button" accessibilityLabel="Take this photo out">
          <Icon name="trash" size={18} color={colors.text} />
        </Pressable>
      </View>

      <View style={styles.pages} onLayout={(e) => setPage({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
        {page ? (
          <FlatList
            ref={pagesRef}
            key={Math.round(page.width)}
            horizontal
            pagingEnabled
            data={photos}
            extraData={page.height}
            initialScrollIndex={Math.min(current, photos.length - 1)}
            getItemLayout={(_, i) => ({ length: page.width, offset: page.width * i, index: i })}
            keyExtractor={(p) => p.assetId || p.uri}
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onMomentumScrollEnd={(e) => setCurrent(Math.max(0, Math.min(photos.length - 1, Math.round(e.nativeEvent.contentOffset.x / page.width))))}
            renderItem={({ item, index }) => (
              <Image source={{ uri: item.uri }} style={page} contentFit="contain" accessibilityLabel={`Photo ${index + 1} of ${photos.length}`} />
            )}
          />
        ) : null}
      </View>

      <Animated.View style={[styles.foot, sides, footPadding]}>
        {several ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip} keyboardShouldPersistTaps="handled">
            {photos.map((p, i) => (
              <Pressable
                key={p.assetId || p.uri}
                onPress={() => show(i)}
                style={[styles.thumb, i === current && styles.thumbCurrent]}
                accessibilityRole="button"
                accessibilityLabel={`Photo ${i + 1} of ${photos.length}`}
                accessibilityState={{ selected: i === current }}
              >
                <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} alt="" />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        <View style={styles.row}>
          <TextInput
            style={styles.input}
            value={draft.text}
            onChangeText={onChangeText}
            onSelectionChange={(e) => (selection.current = e.nativeEvent.selection)}
            placeholder="Add a caption"
            placeholderTextColor={colors.textFaint}
            accessibilityLabel={several ? 'Caption for the photos' : 'Caption'}
            multiline
            maxLength={MAX_BODY}
          />
          <Pressable
            onPress={send}
            style={({ pressed }) => [styles.send, pressed && styles.pressed]}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={several ? `Send ${photos.length} photos` : 'Send photo'}
          >
            <Icon name="arrow.up" size={18} color={colors.navy} />
          </Pressable>
        </View>
      </Animated.View>
    </KeyboardRoom>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navyDeep },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingBottom: space.sm },
  round: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.steel },
  titles: { flex: 1, alignItems: 'center' },
  count: { ...type.headline, color: colors.text, fontVariant: ['tabular-nums'] },
  to: { ...type.footnote, color: colors.textMuted },
  pages: { flex: 1 },
  foot: { gap: space.sm, paddingTop: space.sm, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  strip: { gap: space.sm, paddingVertical: space.xxs, flexGrow: 1, justifyContent: 'center' },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.sm, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  thumbCurrent: { borderColor: colors.gold },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    paddingLeft: space.lg,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: colors.navy,
    boxShadow: shadows.hairline
  },
  input: { flex: 1, color: colors.text, fontSize: type.callout.fontSize, maxHeight: 120, paddingTop: 9, paddingBottom: 9 },
  send: { width: 36, height: 36, borderRadius: radius.pill, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.8 }
});
