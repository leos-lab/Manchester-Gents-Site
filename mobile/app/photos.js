import { useRef, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { getViewerSession, savePhotoToLibrary } from '../src/lib/gallery';
import { reportHref } from '../src/lib/report';
import { explainSaveBlocked, isSaveBlocked } from '../src/lib/saveBlocked';
import { BackupImage } from '../src/components/BackupImage';
import { Glass } from '../src/components/Glass';
import { Icon } from '../src/components/Icon';
import { colors, radius, space, type } from '../src/theme';

const IOS = process.env.EXPO_OS === 'ios';

// Full-screen photo viewer with native toolbars: Done in the header, Share,
// Save photo and Report in the bottom toolbar, each with its words. Swipe
// between photos; it counts against the whole gallery ("1 of 79") and loads
// more as you near the end of what's loaded.
export default function PhotoViewer() {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [session] = useState(getViewerSession);
  const [photos, setPhotos] = useState(session.photos);
  const [more, setMore] = useState(Boolean(session.loadMore));
  const loadingMore = useRef(false);
  const [current, setCurrent] = useState(session.index);
  const [saving, setSaving] = useState(false);
  const [zoomed, setZoomed] = useState(false); // while zoomed in, swiping pans the photo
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

  const report = () =>
    photo && router.push(reportHref({ kind: 'photo', targetId: photo.id, eventId: session.eventId }));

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

  const share = () =>
    photo && Share.share({ url: photo.original, message: IOS ? undefined : photo.original }).catch(() => {});

  return (
    <View style={styles.screen}>
      {/* Centre of the top bar: which photo, and who shared it. */}
      <Stack.Screen
        options={{
          title: counter,
          headerTitle: () => (
            <Glass style={styles.title}>
              <Text style={styles.count}>{counter}</Text>
              {photo?.uploaderName ? (
                <Text style={styles.credit} numberOfLines={1}>
                  {photo.uploaderName}
                </Text>
              ) : null}
            </Glass>
          )
        }}
      />
      {IOS ? (
        <>
          {/* Top right: the secondary toolbar (on the folded iPhone Duo's rail). */}
          <Stack.Toolbar placement="right">
            <Stack.Toolbar.Button onPress={() => router.back()} variant="prominent" tintColor={colors.headerTint}>
              Done
            </Stack.Toolbar.Button>
          </Stack.Toolbar>
          {/* Words, not bare icons: which one saves is the question people had. */}
          <Stack.Toolbar placement="bottom">
            <Stack.Toolbar.Button onPress={share} variant="prominent" tintColor={colors.headerTint}>
              <Stack.Toolbar.Icon sf="square.and.arrow.up" />
              <Stack.Toolbar.Label>Share</Stack.Toolbar.Label>
            </Stack.Toolbar.Button>
            <Stack.Toolbar.Spacer />
            <Stack.Toolbar.Button onPress={save} disabled={saving} variant="prominent" tintColor={colors.headerTint}>
              <Stack.Toolbar.Label>{saving ? 'Saving…' : 'Save photo'}</Stack.Toolbar.Label>
            </Stack.Toolbar.Button>
            <Stack.Toolbar.Spacer />
            <Stack.Toolbar.Button onPress={report} variant="prominent" tintColor={colors.headerTint}>
              <Stack.Toolbar.Label>Report</Stack.Toolbar.Label>
            </Stack.Toolbar.Button>
          </Stack.Toolbar>
        </>
      ) : null}

      {/* Folding or unfolding (or rotating) changes the page width, which would
          leave the list part-way between photos. Rebuild it at the new width,
          on the photo being viewed. */}
      <FlatList
        key={`page-${Math.round(width)}`}
        horizontal
        pagingEnabled
        scrollEnabled={!zoomed}
        data={photos}
        initialScrollIndex={current}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        keyExtractor={(p) => p.id}
        showsHorizontalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
        onMomentumScrollEnd={(e) => setCurrent(Math.round(e.nativeEvent.contentOffset.x / width))}
        onEndReached={loadMore}
        onEndReachedThreshold={2}
        renderItem={({ item }) => (
          <ZoomablePage width={width} height={height} onZoomChange={setZoomed}>
            <BackupImage
              uri={item.full}
              backupUri={item.backupFull}
              placeholder={{ uri: item.medium }}
              style={{ width, height }}
              contentFit="contain"
              transition={150}
              accessibilityLabel={item.uploaderName ? `Photo shared by ${item.uploaderName}` : 'Photo'}
            />
          </ZoomablePage>
        )}
      />
      {/* Android's toolbar can't show SF Symbols, so Share and Save sit in a
          plain bar over the bottom of the photo (back closes the viewer). */}
      {!IOS ? (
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
    </View>
  );
}

// Pinch to zoom (up to 4x) with iOS's own zooming scroll view; double-tap
// zooms in on that spot, or back out.
function ZoomablePage({ width, height, onZoomChange, children }) {
  const ref = useRef(null);
  const scale = useRef(1);
  const lastTap = useRef(0);

  const onDoubleTap = (e) => {
    const now = Date.now();
    if (now - lastTap.current > 280) {
      lastTap.current = now;
      return;
    }
    lastTap.current = 0;
    const zoomIn = scale.current <= 1.01;
    const { locationX: x, locationY: y } = e.nativeEvent;
    const w = zoomIn ? width / 2.5 : width;
    const h = zoomIn ? height / 2.5 : height;
    ref.current?.scrollResponderZoomTo?.({ x: zoomIn ? x - w / 2 : 0, y: zoomIn ? y - h / 2 : 0, width: w, height: h, animated: true });
  };

  return (
    <ScrollView
      ref={ref}
      style={{ width, height }}
      contentContainerStyle={{ width, height }}
      maximumZoomScale={4}
      minimumZoomScale={1}
      bouncesZoom
      centerContent
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      contentInsetAdjustmentBehavior="never"
      scrollEventThrottle={32}
      onScroll={(e) => {
        const next = e.nativeEvent.zoomScale ?? 1;
        if ((next > 1.01) !== (scale.current > 1.01)) onZoomChange(next > 1.01);
        scale.current = next;
      }}
    >
      <Pressable onPress={onDoubleTap} accessible={false}>
        {children}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.black },
  title: { alignItems: 'center', maxWidth: 260, paddingHorizontal: space.lg, paddingVertical: 6, borderRadius: radius.pill, overflow: 'hidden' },
  count: { ...type.headline, color: colors.text, fontVariant: ['tabular-nums'] },
  credit: { ...type.caption, color: colors.textMuted },
  androidBar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.xl, paddingTop: space.md, backgroundColor: colors.photoScrim },
  androidButton: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  androidAction: { ...type.callout, color: colors.gold, fontWeight: '600' }
});
