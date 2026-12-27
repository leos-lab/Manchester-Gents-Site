import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList as RNFlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Alert } from '../src/lib/alert';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlatList, GestureDetector, GestureHandlerRootView, ScrollView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { hiddenPhotos } from '../src/lib/hiddenPhotos';
import { getViewerSession, photoToShare, savePhotoToLibrary } from '../src/lib/gallery';
import { sharePhoto } from '../src/lib/sharePhoto';
import { reportHref } from '../src/lib/report';
import { explainSaveBlocked, isSaveBlocked } from '../src/lib/saveBlocked';
import { BackupImage } from '../src/components/BackupImage';
import { Icon } from '../src/components/Icon';
import { colors, radius, space, type } from '../src/theme';
import { HEADER_MAX_SCALE } from '../src/components/PaneHeader';

const IOS = process.env.EXPO_OS === 'ios';

// The thumbnail strip along the bottom, as in Photos: the photo you're on
// sits in the middle; drag the strip to scrub, or tap a thumbnail.
const THUMB_W = 34;
const THUMB_H = 46;
const THUMB_GAP = 2;
const STEP = THUMB_W + THUMB_GAP;
// How far a photo is dragged down (or how fast) before letting go closes it.
const CLOSE_DISTANCE = 120;
const CLOSE_VELOCITY = 900;

// Full-screen photo viewer, like Photos: swipe between photos, pinch or
// double-tap to zoom, tap to hide everything but the photo, drag down to
// close. Done in the header; Share, Save photo and Report in the bottom
// toolbar, each with its words. It counts against the whole gallery
// ("1 of 79") and loads more as you near the end of what's loaded.
export default function PhotoViewer() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [session] = useState(getViewerSession);
  const [photos, setPhotos] = useState(session.photos);
  const [more, setMore] = useState(Boolean(session.loadMore));
  const loadingMore = useRef(false);
  const [current, setCurrent] = useState(session.index);
  const currentRef = useRef(session.index);
  const [saving, setSaving] = useState(false);
  const [zoomed, setZoomed] = useState(false); // while zoomed in, swiping pans the photo
  const [chrome, setChrome] = useState(true); // the bars and the strip (tap the photo to hide them)
  const chromeBeforeDrag = useRef(true);
  const pagesRef = useRef(null);
  const stripRef = useRef(null);
  const scrubbing = useRef(false); // the strip is being dragged: it leads, the photos follow
  const photo = photos[current];
  const total = Math.max(session.total || 0, photos.length);
  const counter = photos.length ? `${current + 1} of ${total}` : '';

  const loadMore = async () => {
    if (!more || loadingMore.current || !session.loadMore) return;
    loadingMore.current = true;
    try {
      const result = await session.loadMore();
      setPhotos((list) => [...list, ...result.photos.filter((p) => !list.some((q) => q.id === p.id))]);
      setMore(result.hasMore);
    } catch {
      // try again on the next swipe
    } finally {
      loadingMore.current = false;
    }
  };

  const report = () => photo && router.push(reportHref({ kind: 'photo', targetId: photo.id, eventId: session.eventId }));

  // Back from reporting it, and it's hidden from everyone now: so is this.
  const photoId = photo?.id;
  useFocusEffect(
    useCallback(() => {
      if (hiddenPhotos().has(photoId)) router.back();
    }, [photoId, router])
  );

  const save = async () => {
    if (!photo || saving) return;
    setSaving(true);
    try {
      await savePhotoToLibrary(photo);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert('Saved to Photos');
    } catch (e) {
      if (isSaveBlocked(e)) explainSaveBlocked();
      else Alert.alert('Couldn’t save', e.message);
    } finally {
      setSaving(false);
    }
  };

  // Shares the picture itself, not a link to the photo server (F6).
  const [sharing, setSharing] = useState(false);
  const share = async () => {
    if (!photo || sharing) return;
    setSharing(true);
    try {
      const file = await photoToShare(photo, current + 1, session.title);
      await sharePhoto(file);
    } catch (e) {
      Alert.alert('Couldn’t share the photo', e.message);
    } finally {
      setSharing(false);
    }
  };

  // ---- Which photo: the pages and the strip keep each other in step. ----
  const select = useCallback(
    (index, { fromStrip = false } = {}) => {
      if (index === currentRef.current) return;
      currentRef.current = index;
      setCurrent(index);
      if (fromStrip) pagesRef.current?.scrollToOffset({ offset: index * width, animated: false });
      else if (!scrubbing.current) stripRef.current?.scrollToOffset({ offset: index * STEP, animated: true });
    },
    [width]
  );

  const onPagesScroll = (e) => {
    if (scrubbing.current) return;
    const index = Math.round(e.nativeEvent.contentOffset.x / width);
    if (index >= 0 && index < photos.length) select(index);
  };

  const onStripScroll = (e) => {
    if (!scrubbing.current) return;
    const index = Math.min(photos.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / STEP)));
    select(index, { fromStrip: true });
  };
  const stopScrubbing = () => {
    scrubbing.current = false;
  };

  const jumpTo = (index) => {
    select(index, { fromStrip: true });
    stripRef.current?.scrollToOffset({ offset: index * STEP, animated: true });
  };

  // A new page width (folding, unfolding, rotating) rebuilds the pages at
  // the photo being viewed; the strip re-centres on it too.
  useEffect(() => {
    stripRef.current?.scrollToOffset({ offset: currentRef.current * STEP, animated: false });
  }, [width]);

  // ---- Drag down to close. ----
  const dragY = useSharedValue(0);
  const close = useCallback(() => router.back(), [router]);
  const hideChromeForDrag = useCallback(() => {
    setChrome((was) => {
      chromeBeforeDrag.current = was;
      return false;
    });
  }, []);
  const restoreChrome = useCallback(() => setChrome(chromeBeforeDrag.current), []);

  const dismiss = usePanGesture({
    enabled: !zoomed,
    maxPointers: 1,
    activeOffsetY: 12, // downwards only
    failOffsetY: -12,
    failOffsetX: [-14, 14], // sideways is for the next photo
    onActivate: () => {
      'worklet';
      scheduleOnRN(hideChromeForDrag);
    },
    onUpdate: (e) => {
      'worklet';
      dragY.value = Math.max(0, e.translationY);
    },
    onDeactivate: (e) => {
      'worklet';
      if (e.translationY > CLOSE_DISTANCE || e.velocityY > CLOSE_VELOCITY) {
        dragY.value = withTiming(height, { duration: 200 });
        scheduleOnRN(close);
      } else {
        dragY.value = withSpring(0, { damping: 22, stiffness: 260 });
        scheduleOnRN(restoreChrome);
      }
    }
  });

  // The photo follows the finger and shrinks a little; the black behind it
  // fades, showing the gallery underneath.
  const photoStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: dragY.value }, { scale: interpolate(dragY.value, [0, height], [1, 0.7], Extrapolation.CLAMP) }]
  }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(dragY.value, [0, height * 0.6], [1, 0], Extrapolation.CLAMP)
  }));
  const stripOpacity = useSharedValue(1);
  useEffect(() => {
    stripOpacity.value = withTiming(chrome ? 1 : 0, { duration: 180 });
  }, [chrome, stripOpacity]);
  const stripStyle = useAnimatedStyle(() => ({ opacity: stripOpacity.value }));

  const bottomBar = IOS ? 52 : 56; // the toolbar (iOS) or the Share / Save / Report bar
  const stripPad = width / 2 - THUMB_W / 2;
  // Where the strip starts, worked out once per width (the strip is rebuilt
  // for a new width). A fresh object on every render made iOS apply it again
  // after each photo change, on top of the scroll to the photo, so the strip
  // ended up twice as far along with nothing to its right (L13).
  const stripStart = useMemo(() => ({ x: currentRef.current * STEP, y: 0 }), [width]); // eslint-disable-line react-hooks/exhaustive-deps

  // A native modal sits outside the app's gesture root, so it has its own.
  return (
    <GestureHandlerRootView style={styles.screen}>
      <StatusBar hidden={!chrome} animated />
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} pointerEvents="none" />
      {/* Centre of the top bar: which photo, and who shared it. */}
      <Stack.Screen
        options={{
          title: chrome ? counter : '',
          // The header stays (so nothing moves); its title hides with the bars.
          headerTitle: () =>
            chrome ? (
              // A navy pill, like the Done button, so it reads over a bright
              // ceiling; a fixed width, so a long credit doesn't move it (F5).
              <View style={[styles.title, styles.titleSolid, { width: Math.min(260, width - 180) }]}>
                {/* Header text stops growing at large sizes, as iOS's own (F9). */}
                <Text style={styles.count} numberOfLines={1} maxFontSizeMultiplier={HEADER_MAX_SCALE}>
                  {counter}
                </Text>
                {photo?.uploaderName ? (
                  <Text style={styles.credit} numberOfLines={1} maxFontSizeMultiplier={HEADER_MAX_SCALE}>
                    {photo.uploaderName}
                  </Text>
                ) : null}
              </View>
            ) : null
        }}
      />
      {IOS ? (
        <>
          {/* Hidden with the bars (tap the photo); unmounting a toolbar leaves its items behind. */}
          {/* Top right: the secondary toolbar (on the folded iPhone Duo's rail). */}
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button hidden={!chrome} onPress={() => router.back()} variant="prominent" tintColor={colors.headerTint}>
              Done
            </Stack.Toolbar.Button>
          </Stack.Toolbar>
          {/* Words, not bare icons: which one saves is the question people had. */}
          <Stack.Toolbar placement="bottom">
            <Stack.Toolbar.Button hidden={!chrome} onPress={share} variant="prominent" tintColor={colors.headerTint}>
              <Stack.Toolbar.Icon sf="square.and.arrow.up" />
              <Stack.Toolbar.Label>Share</Stack.Toolbar.Label>
            </Stack.Toolbar.Button>
            <Stack.Toolbar.Spacer hidden={!chrome} />
            <Stack.Toolbar.Button hidden={!chrome} onPress={save} disabled={saving} variant="prominent" tintColor={colors.headerTint}>
              <Stack.Toolbar.Label>{saving ? 'Saving…' : 'Save photo'}</Stack.Toolbar.Label>
            </Stack.Toolbar.Button>
            <Stack.Toolbar.Spacer hidden={!chrome} />
            <Stack.Toolbar.Button hidden={!chrome} onPress={report} variant="prominent" tintColor={colors.headerTint}>
              <Stack.Toolbar.Label>Report</Stack.Toolbar.Label>
            </Stack.Toolbar.Button>
          </Stack.Toolbar>
        </>
      ) : null}

      <GestureDetector gesture={dismiss}>
        <Animated.View style={[styles.pages, photoStyle]}>
          {/* Folding or unfolding (or rotating) changes the page width, which
              would leave the list part-way between photos. Rebuild it at the
              new width, on the photo being viewed. Waits for the drag-down to
              fail, so a downward swipe closes rather than nudging the page. */}
          <FlatList
            ref={pagesRef}
            key={`page-${Math.round(width)}`}
            requireToFail={dismiss}
            horizontal
            pagingEnabled
            scrollEnabled={!zoomed}
            data={photos}
            initialScrollIndex={currentRef.current}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            keyExtractor={(p) => p.id}
            showsHorizontalScrollIndicator={false}
            contentInsetAdjustmentBehavior="never"
            scrollEventThrottle={16}
            onScroll={onPagesScroll}
            onMomentumScrollEnd={(e) => select(Math.round(e.nativeEvent.contentOffset.x / width))}
            onEndReached={loadMore}
            onEndReachedThreshold={2}
            windowSize={3}
            renderItem={({ item }) => (
              <ZoomablePage width={width} height={height} dismiss={dismiss} onZoomChange={setZoomed} onTap={() => setChrome((c) => !c)}>
                <BackupImage
                  uri={item.full}
                  backupUri={item.backupFull}
                  placeholder={{ uri: item.medium }}
                  style={{ width, height }}
                  contentFit="contain"
                  // The same fit, or it shows at its own smaller size and then jumps.
                  placeholderContentFit="contain"
                  transition={150}
                  accessibilityLabel={item.uploaderName ? `Photo shared by ${item.uploaderName}` : 'Photo'}
                />
              </ZoomablePage>
            )}
          />
        </Animated.View>
      </GestureDetector>

      {/* The strip: every photo, the one you're on in the middle. */}
      {photos.length > 1 ? (
        <Animated.View style={[styles.strip, { bottom: insets.bottom + bottomBar + space.sm }, stripStyle]} pointerEvents={chrome ? 'box-none' : 'none'}>
          <RNFlatList
            ref={stripRef}
            key={`strip-${Math.round(width)}`}
            horizontal
            data={photos}
            keyExtractor={(p) => p.id}
            // Starts with the photo being viewed in the middle (offset i * STEP
            // centres thumbnail i, given the half-screen padding either side).
            contentOffset={stripStart}
            getItemLayout={(_, i) => ({ length: STEP, offset: stripPad + STEP * i, index: i })}
            contentContainerStyle={{ paddingHorizontal: stripPad }}
            showsHorizontalScrollIndicator={false}
            snapToInterval={STEP}
            decelerationRate="fast"
            scrollEventThrottle={16}
            onScrollBeginDrag={() => {
              scrubbing.current = true;
            }}
            onScroll={onStripScroll}
            onScrollEndDrag={(e) => {
              if (!e.nativeEvent.velocity?.x) stopScrubbing();
            }}
            onMomentumScrollEnd={stopScrubbing}
            onEndReached={loadMore}
            onEndReachedThreshold={3}
            // Thumbnails are tiny: render them all, so the strip is never
            // blank either side of the photo it has just centred on (L13).
            initialNumToRender={Math.max(photos.length, 30)}
            windowSize={31}
            maxToRenderPerBatch={60}
            removeClippedSubviews={false}
            renderItem={({ item, index }) => (
              <Pressable
                onPress={() => jumpTo(index)}
                style={styles.thumbSlot}
                accessibilityRole="button"
                accessibilityLabel={`Photo ${index + 1} of ${total}`}
                accessibilityState={{ selected: index === current }}
              >
                <Image
                  source={{ uri: item.thumb }}
                  recyclingKey={item.id}
                  style={[styles.thumb, index === current && styles.thumbCurrent]}
                  contentFit="cover"
                  accessible={false}
                  alt=""
                />
              </Pressable>
            )}
          />
        </Animated.View>
      ) : null}

      {/* Android's toolbar can't show SF Symbols, so Share and Save sit in a
          plain bar over the bottom of the photo (back closes the viewer). */}
      {!IOS && chrome ? (
        <View style={[styles.androidBar, { paddingBottom: insets.bottom + space.md }]}>
          <Pressable onPress={share} hitSlop={12} accessibilityRole="button" style={styles.androidButton}>
            <Icon name="square.and.arrow.up" size={20} color={colors.gold} />
            <Text style={styles.androidAction}>Share</Text>
          </Pressable>
          <Pressable onPress={save} disabled={saving} hitSlop={12} accessibilityRole="button" style={styles.androidButton}>
            <Icon name="square.and.arrow.down" size={20} color={colors.gold} />
            <Text style={styles.androidAction}>{saving ? 'Saving…' : 'Save photo'}</Text>
          </Pressable>
          <Pressable onPress={report} hitSlop={12} accessibilityRole="button" style={styles.androidButton}>
            <Icon name="flag" size={20} color={colors.gold} />
            <Text style={styles.androidAction}>Report</Text>
          </Pressable>
        </View>
      ) : null}
    </GestureHandlerRootView>
  );
}

// Pinch to zoom (up to 4x) with iOS's own zooming scroll view; double-tap
// zooms in on that spot, or back out. A single tap shows or hides the bars.
function ZoomablePage({ width, height, dismiss, onZoomChange, onTap, children }) {
  const ref = useRef(null);
  const scale = useRef(1);
  const lastTap = useRef(0);
  const tapTimer = useRef(null);
  const [zoomedIn, setZoomedIn] = useState(false);

  useEffect(() => () => clearTimeout(tapTimer.current), []);

  const onPress = (e) => {
    const now = Date.now();
    const { locationX: x, locationY: y } = e.nativeEvent;
    if (now - lastTap.current > 280) {
      lastTap.current = now;
      // Wait to see whether a second tap follows (a double-tap zooms).
      tapTimer.current = setTimeout(onTap, 280);
      return;
    }
    clearTimeout(tapTimer.current);
    lastTap.current = 0;
    const zoomIn = scale.current <= 1.01;
    const w = zoomIn ? width / 2.5 : width;
    const h = zoomIn ? height / 2.5 : height;
    ref.current?.scrollResponderZoomTo?.({ x: zoomIn ? x - w / 2 : 0, y: zoomIn ? y - h / 2 : 0, width: w, height: h, animated: true });
  };

  return (
    <ScrollView
      ref={ref}
      requireToFail={dismiss}
      style={{ width, height }}
      contentContainerStyle={{ width, height }}
      maximumZoomScale={4}
      minimumZoomScale={1}
      bouncesZoom
      centerContent
      // Not zoomed in, the photo doesn't bounce about: a drag down closes it.
      alwaysBounceVertical={zoomedIn}
      alwaysBounceHorizontal={false}
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      contentInsetAdjustmentBehavior="never"
      scrollEventThrottle={32}
      onScroll={(e) => {
        const next = e.nativeEvent.zoomScale ?? 1;
        if (next > 1.01 !== scale.current > 1.01) {
          onZoomChange(next > 1.01);
          setZoomedIn(next > 1.01);
        }
        scale.current = next;
      }}
    >
      <Pressable onPress={onPress} accessible={false}>
        {children}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  backdrop: { backgroundColor: colors.black },
  pages: { flex: 1 },
  strip: { position: 'absolute', left: 0, right: 0, height: THUMB_H },
  thumbSlot: { width: STEP, height: THUMB_H, paddingRight: THUMB_GAP },
  thumb: { width: THUMB_W, height: THUMB_H, opacity: 0.45 },
  thumbCurrent: { opacity: 1 },
  title: { alignItems: 'center', maxWidth: 260, paddingHorizontal: space.lg, paddingVertical: 6, borderRadius: radius.pill, overflow: 'hidden' },
  count: { ...type.headline, color: colors.text, fontVariant: ['tabular-nums'] },
  credit: { ...type.caption, color: colors.textMuted },
  titleSolid: { backgroundColor: colors.headerTint, minWidth: 120 },
  androidBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    backgroundColor: colors.photoScrim
  },
  androidButton: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  androidAction: { ...type.callout, color: colors.gold, fontWeight: '600' }
});
