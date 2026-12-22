import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, ScrollView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Extrapolation, interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Alert } from '../src/lib/alert';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { File } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { privateImage } from '../src/lib/api';
import { chatPhotoFolder } from '../src/lib/chatPhotoFiles';
import { clockTime, dayDivider } from '../src/lib/format';
import { sharePhoto } from '../src/lib/sharePhoto';
import { explainSaveBlocked } from '../src/lib/saveBlocked';
import { Icon } from '../src/components/Icon';
import { colors, radius, space, type } from '../src/theme';
import { plainError } from '../src/lib/plainError';

// How far a photo is dragged down (or how fast) before letting go closes it,
// as in the gallery (app/photos.js).
const CLOSE_DISTANCE = 120;
const CLOSE_VELOCITY = 900;

// A chat photo, full screen: pinch or double-tap to zoom, drag down to close,
// save to Photos, share. Opened from a photo bubble (src/screens/ChatRoom.js) with either a
// private `path` (loaded through the website, which checks the viewer is in
// the chat) or a plain `url`, plus who sent it and when.
export default function ChatPhoto() {
  const { path, url, from, at } = useLocalSearchParams();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const source = path ? privateImage(String(path)) : { uri: String(url || '') };
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(null); // 'save' | 'share'
  const [zoomed, setZoomed] = useState(false);
  const [scroller, setScroller] = useState(null);

  const caption = [from, at ? `${dayDivider(at)}, ${clockTime(at)}` : null].filter(Boolean).join(' · ');

  // The photo in the app's cache, for saving and sharing the picture itself.
  const download = async () => {
    const dir = chatPhotoFolder();
    const name = `chat-${String(path || url)
      .replace(/[^a-z0-9]+/gi, '-')
      .slice(-60)}.jpg`;
    return File.downloadFileAsync(source.uri, new File(dir, name), { headers: source.headers, idempotent: true });
  };

  const save = async () => {
    if (busy) return;
    setBusy('save');
    try {
      const permission = await MediaLibrary.requestPermissionsAsync(true);
      if (!permission.granted) {
        explainSaveBlocked();
        return;
      }
      const file = await download();
      await MediaLibrary.Asset.create(file.uri);
      Alert.alert('Saved to Photos');
    } catch (e) {
      Alert.alert('Couldn’t save the photo', plainError(e));
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    if (busy) return;
    setBusy('share');
    try {
      const file = await download();
      await sharePhoto(file);
    } catch (e) {
      Alert.alert('Couldn’t share the photo', plainError(e));
    } finally {
      setBusy(null);
    }
  };

  // Double tap: zoom in to 2x, or back out.
  const toggleZoom = () => {
    if (!scroller) return;
    if (zoomed) scroller.scrollResponderZoomTo?.({ x: 0, y: 0, width, height, animated: true });
    else scroller.scrollResponderZoomTo?.({ x: width / 4, y: height / 4, width: width / 2, height: height / 2, animated: true });
  };

  // Drag down to close: the photo follows the finger and shrinks a little,
  // and the black behind it and the buttons fade, showing the chat.
  const dragY = useSharedValue(0);
  const close = useCallback(() => router.back(), [router]);
  const dismiss = usePanGesture({
    enabled: !zoomed,
    maxPointers: 1,
    activeOffsetY: 12, // downwards only
    failOffsetY: -12,
    failOffsetX: [-24, 24],
    onUpdate: (e) => {
      'worklet';
      dragY.set(Math.max(0, e.translationY));
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > CLOSE_DISTANCE || e.velocityY > CLOSE_VELOCITY) {
        dragY.set(withTiming(height, { duration: 200, reduceMotion: ReduceMotion.System }));
        scheduleOnRN(close);
      } else dragY.set(withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: e.velocityY, reduceMotion: ReduceMotion.System }));
    }
  });
  const photoStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: dragY.get() }, { scale: interpolate(dragY.get(), [0, height], [1, 0.7], Extrapolation.CLAMP) }]
  }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: interpolate(dragY.get(), [0, height * 0.6], [1, 0], Extrapolation.CLAMP) }));
  const barStyle = useAnimatedStyle(() => ({ opacity: interpolate(dragY.get(), [0, 80], [1, 0], Extrapolation.CLAMP) }));

  let lastTap = 0;
  const onTap = () => {
    const now = Date.now();
    if (now - lastTap < 300) toggleZoom();
    lastTap = now;
  };

  return (
    // A native modal sits outside the app's gesture root, so it has its own.
    <GestureHandlerRootView style={styles.screen}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} pointerEvents="none" />
      <GestureDetector gesture={dismiss}>
        <Animated.View style={[StyleSheet.absoluteFill, photoStyle]}>
          <ScrollView
            ref={setScroller}
            requireToFail={dismiss}
            alwaysBounceVertical={false}
            style={StyleSheet.absoluteFill}
            contentContainerStyle={{ width, height }}
            maximumZoomScale={4}
            minimumZoomScale={1}
            centerContent
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
            onScroll={(e) => setZoomed(e.nativeEvent.zoomScale > 1.01)}
            scrollEventThrottle={64}
          >
            <Pressable
              onPress={onTap}
              style={{ width, height }}
              accessibilityLabel={caption ? `Photo from ${caption}` : 'Photo'}
              accessibilityHint="Pinch or double-tap to zoom"
            >
              <Image
                source={source}
                style={{ width, height }}
                contentFit="contain"
                transition={150}
                onLoad={() => setLoaded(true)}
                onError={() => setFailed(true)}
              />
            </Pressable>
          </ScrollView>
        </Animated.View>
      </GestureDetector>
      {!loaded && !failed ? <ActivityIndicator color={colors.gold} style={styles.spinner} /> : null}
      {failed ? <Text style={styles.failed}>This photo can’t be loaded right now.</Text> : null}

      <Animated.View style={[styles.top, barStyle, { paddingTop: insets.top + space.sm, paddingLeft: insets.left + space.md, paddingRight: insets.right + space.md }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.round} accessibilityRole="button" accessibilityLabel="Close">
          <Icon name="xmark" size={18} color={colors.text} />
        </Pressable>
        {caption ? (
          <View style={styles.captionPlace}>
            <Text style={styles.caption} numberOfLines={1}>
              {caption}
            </Text>
          </View>
        ) : null}
        <View style={styles.spacer} />
      </Animated.View>

      <Animated.View style={[styles.bottom, barStyle, { paddingBottom: insets.bottom + space.md, paddingLeft: insets.left + space.lg, paddingRight: insets.right + space.lg }]}>
        <Pressable onPress={share} disabled={!loaded || Boolean(busy)} style={styles.action} accessibilityRole="button" accessibilityLabel="Share">
          {busy === 'share' ? <ActivityIndicator color={colors.text} /> : <Icon name="square.and.arrow.up" size={22} color={colors.text} />}
          <Text style={styles.actionLabel}>Share</Text>
        </Pressable>
        <Pressable onPress={save} disabled={!loaded || Boolean(busy)} style={styles.action} accessibilityRole="button" accessibilityLabel="Save to Photos">
          {busy === 'save' ? <ActivityIndicator color={colors.text} /> : <Icon name="square.and.arrow.down" size={22} color={colors.text} />}
          <Text style={styles.actionLabel}>Save</Text>
        </Pressable>
      </Animated.View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  backdrop: { backgroundColor: colors.black },
  spacer: { width: 36 },
  spinner: { position: 'absolute', alignSelf: 'center', top: '50%' },
  failed: { ...type.callout, color: colors.textMuted, position: 'absolute', alignSelf: 'center', top: '50%', paddingHorizontal: space.xl, textAlign: 'center' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  round: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.photoScrim },
  // The same dark backing as the buttons, only as wide as the words, so they
  // read over a bright photo.
  captionPlace: { flex: 1, alignItems: 'center' },
  caption: {
    ...type.footnote,
    color: colors.text,
    textAlign: 'center',
    fontWeight: '600',
    maxWidth: '100%',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: colors.photoScrim
  },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between' },
  action: {
    minWidth: 64,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.photoScrim
  },
  actionLabel: { ...type.caption, color: colors.text }
});
