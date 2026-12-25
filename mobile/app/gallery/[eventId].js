import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { ActivityIndicator, FlatList, PixelRatio, Pressable, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Alert } from '../../src/lib/alert';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { COMPATIBLE_PHOTOS } from '../../src/lib/filePart';
import * as ImagePicker from 'expo-image-picker';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../src/lib/api';
import { hiddenPhotos, onHiddenPhotos } from '../../src/lib/hiddenPhotos';
import { loadPhotos, openViewerSession, savePhotoToLibrary, uploadPhotos } from '../../src/lib/gallery';
import { explainSaveBlocked, isSaveBlocked } from '../../src/lib/saveBlocked';
import { askUploaderName } from '../../src/lib/uploadCredit';
import { useNightsChanged } from '../../src/lib/nightEvents';
import { nightHref, useTab } from '../../src/lib/useNightActions';
import { EmptyState } from '../../src/components/EmptyState';
import { Button } from '../../src/components/Button';
import { HeaderActions } from '../../src/components/HeaderActions';
import { Glass } from '../../src/components/Glass';
import { Icon } from '../../src/components/Icon';
import { colors, PHOTO_TILE_POSITION, radius, space, type, WIDE_BREAKPOINT } from '../../src/theme';
import { BackupImage } from '../../src/components/BackupImage';
import { CoverImage, coverOf, NightSentence } from '../../src/components/night';
import { nightWhere, photosLine } from '../../src/lib/nights';

const GAP = 2;

export default function Gallery() {
  // ?assets=1: the admin-only "Event assets" gallery (cover, promo material).
  const { eventId, assets: assetsParam } = useLocalSearchParams();
  const assets = assetsParam === '1';
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [gallery, setGallery] = useState(null);
  const [loaded, setPhotos] = useState([]);
  // One reported and hidden since it was loaded goes too.
  const gone = useSyncExternalStore(onHiddenPhotos, hiddenPhotos);
  const photos = useMemo(() => loaded.filter((p) => !gone.has(p.id)), [loaded, gone]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadedTotal, setTotal] = useState(0);
  const total = Math.max(0, loadedTotal - (loaded.length - photos.length));
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const router = useRouter();
  const tab = useTab();
  // Select mode (long-press a photo, or "Select"): save several or all.
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState(() => new Set());
  const [saving, setSaving] = useState(null); // { done, total }
  const headerHeight = useHeaderHeight();
  // The night itself, for the cover band at the top (members' galleries only).
  const [night, setNight] = useState(null);
  const loadNight = useCallback(() => {
    if (assets) return;
    api
      .event(eventId)
      .then(({ event }) => setNight(event))
      .catch(() => {});
  }, [eventId, assets]);
  useEffect(() => {
    loadNight();
  }, [loadNight]);
  useNightsChanged(loadNight);

  const columns = width >= WIDE_BREAKPOINT ? 5 : 3;
  // Leave room for the Duo's folded-state rail (see src/lib/layout.js).
  const tile = Math.floor((width - insets.left - insets.right - GAP * (columns - 1)) / columns);
  // The 400px thumb is too soft for tiles drawn larger than that in pixels.
  const sharp = tile * PixelRatio.get() > 420;

  const loadFirst = useCallback(async () => {
    try {
      const { gallery: g } = await api.gallery(eventId, { assets });
      setGallery(g);
      const result = await loadPhotos(g, 1);
      setPhotos(result.photos);
      setTotal(result.total);
      setHasMore(result.hasMore);
      setPage(1);
      setError(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [eventId, assets]);

  useEffect(() => {
    loadFirst();
  }, [loadFirst]);

  const loadMore = async () => {
    if (!gallery || !hasMore || loading) return;
    setLoading(true);
    try {
      const result = await loadPhotos(gallery, page + 1);
      setPhotos((list) => [...list, ...result.photos.filter((p) => !list.some((q) => q.id === p.id))]);
      setHasMore(result.hasMore);
      setPage(page + 1);
    } catch {
      // keep what we have
    } finally {
      setLoading(false);
    }
  };

  // For the viewer: loads the gallery's next page each time it's called
  // (from where the grid has got to), and adds it to the grid too.
  const morePhotosLoader = () => {
    let next = page + 1;
    return async () => {
      const result = await loadPhotos(gallery, next);
      next += 1;
      setPhotos((list) => [...list, ...result.photos.filter((p) => !list.some((q) => q.id === p.id))]);
      setPage((p) => Math.max(p, next - 1));
      setHasMore(result.hasMore);
      return { photos: result.photos, hasMore: result.hasMore };
    };
  };

  const startSelecting = (photo) => {
    Haptics.selectionAsync().catch(() => {});
    setSelecting(true);
    setSelected(new Set(photo ? [photo.id] : []));
  };

  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
  };

  const toggle = (photo) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(photo.id)) next.delete(photo.id);
      else next.add(photo.id);
      return next;
    });

  // Saves originals to the photo library one at a time, with progress.
  const saveMany = async (list) => {
    if (!list.length) {
      setSaving(null);
      return;
    }
    let failed = 0;
    setSaving({ done: 0, total: list.length });
    for (const [i, photo] of list.entries()) {
      try {
        await savePhotoToLibrary(photo);
      } catch (e) {
        failed += 1;
        if (i === 0 && isSaveBlocked(e)) {
          setSaving(null);
          explainSaveBlocked();
          return;
        }
      }
      setSaving({ done: i + 1, total: list.length });
    }
    setSaving(null);
    const saved = list.length - failed;
    if (!saved) {
      // Nothing saved: say so, and stay in select mode to try again.
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      Alert.alert(list.length === 1 ? 'Couldn’t save the photo' : 'Couldn’t save the photos', 'Check your connection and try again in a moment.');
      return;
    }
    stopSelecting();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Alert.alert(
      `Saved ${saved} ${saved === 1 ? 'photo' : 'photos'} to Photos`,
      failed ? `${failed} couldn’t be saved. Try those again in a moment.` : undefined
    );
  };

  const saveSelected = () => saveMany(photos.filter((p) => selected.has(p.id)));

  // Every photo in the gallery, loading any pages not shown yet.
  const saveAll = () =>
    Alert.alert(total === 1 ? 'Save the photo?' : `Save all ${total} photos?`, `${total === 1 ? 'It’ll' : 'They’ll'} be added to your photo library.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Save all',
        onPress: async () => {
          let all = photos;
          let next = page + 1;
          let more = hasMore;
          setSaving({ done: 0, total });
          try {
            while (more) {
              const result = await loadPhotos(gallery, next);
              all = [...all, ...result.photos.filter((p) => !all.some((q) => q.id === p.id))];
              more = result.hasMore;
              next += 1;
            }
          } catch {
            // save what we have
          }
          await saveMany(all);
        }
      }
    ]);

  const addPhotos = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 30,
      quality: 0.9,
      exif: false,
      ...COMPATIBLE_PHOTOS
    });
    if (result.canceled || !result.assets?.length) return;
    // Who to credit first (the "Add photos" sheet); closing it cancels.
    const uploaderName = await askUploaderName(router, result.assets.length);
    if (uploaderName) upload(result.assets, uploaderName);
  };

  const upload = async (picked, uploaderName) => {
    setUploading(true);
    try {
      const outcome = await uploadPhotos(gallery, picked, undefined, uploaderName);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (outcome.failed?.length) {
        Alert.alert('Some photos didn’t upload', `${outcome.succeeded.length} added, ${outcome.failed.length} failed.`);
      }
      await loadFirst();
    } catch (e) {
      Alert.alert('Upload failed', e.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <Stack.Screen
        options={{
          // The night's name is on its cover band; the bar only shows the buttons.
          title: assets ? 'Sharing' : ''
        }}
      />
      {/* Navy prominent toolbar buttons, as every header action (N1). */}
      <HeaderActions
        actions={[
          { key: 'cancel', label: 'Cancel', onPress: stopSelecting, hidden: !gallery || !selecting },
          { key: 'select', label: 'Select', onPress: () => startSelecting(null), hidden: !gallery || selecting || !photos.length },
          { key: 'add', label: 'Add photos', onPress: addPhotos, busy: uploading, hidden: !gallery || selecting }
        ]}
      />
      <FlatList
        key={columns}
        style={styles.screen}
        contentInsetAdjustmentBehavior={assets ? 'automatic' : 'never'}
        data={photos}
        numColumns={columns}
        keyExtractor={(p) => p.id}
        columnWrapperStyle={{ gap: GAP }}
        contentContainerStyle={{ gap: GAP, paddingBottom: 80, paddingLeft: insets.left, paddingRight: insets.right }}
        onEndReached={loadMore}
        onEndReachedThreshold={0.6}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await loadFirst();
              setRefreshing(false);
            }}
            tintColor={colors.gold}
          />
        }
        ListHeaderComponent={
          assets ? (
            total ? (
              <Text style={styles.count}>{photosLine(total)}</Text>
            ) : null
          ) : (
            <NightBandHeader
              night={night}
              title={night?.title || gallery?.eventTitle || ''}
              total={total}
              firstPhoto={photos[0]}
              topInset={headerHeight}
              insets={insets}
              width={width}
              onOpenNight={() => router.push(nightHref(eventId, tab))}
            />
          )
        }
        renderItem={({ item, index }) => (
          <Pressable
            onPress={() => {
              if (selecting) return toggle(item);
              openViewerSession(photos, index, { total, loadMore: hasMore ? morePhotosLoader() : null, eventId, title: night?.title || gallery?.eventTitle });
              router.push('/photos');
            }}
            onLongPress={() => (selecting ? toggle(item) : startSelecting(item))}
            delayLongPress={300}
            accessibilityRole="imagebutton"
            accessibilityState={selecting ? { selected: selected.has(item.id) } : undefined}
            accessibilityLabel={`Photo ${index + 1}${item.uploaderName ? ` by ${item.uploaderName}` : ''}`}
            accessibilityHint={selecting ? 'Double-tap to select or deselect' : 'Hold to select photos to save'}
          >
            <BackupImage
              uri={sharp ? item.medium : item.thumb}
              backupUri={sharp ? item.backupMedium : item.backupThumb}
              style={{ width: tile, height: tile }}
              contentFit="cover"
              contentPosition={PHOTO_TILE_POSITION}
              recyclingKey={item.id}
              transition={120}
            />
            {selecting ? (
              <View style={[StyleSheet.absoluteFill, selected.has(item.id) && styles.tileSelected]}>
                <View style={[styles.check, selected.has(item.id) && styles.checkOn]}>
                  {selected.has(item.id) ? <Icon name="checkmark" size={13} color={colors.navy} /> : null}
                </View>
              </View>
            ) : null}
          </Pressable>
        )}
        ListFooterComponent={loading && photos.length ? <ActivityIndicator color={colors.gold} style={styles.more} /> : null}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={colors.gold} style={styles.more} />
          ) : error ? (
            <EmptyState symbol="photo.on.rectangle.angled" title="Gallery unavailable" message={error}>
              <Button title="Try again" variant="secondary" onPress={loadFirst} />
            </EmptyState>
          ) : (
            <EmptyState
              symbol="camera"
              title="No photos yet"
              message={
                assets
                  ? 'Only admins see this. Add the cover photo and promo material here; none of it goes in the members’ gallery.'
                  : 'Got some from the night? Add them for everyone.'
              }
            >
              <Button title="Add photos" onPress={addPhotos} loading={uploading} />
            </EmptyState>
          )
        }
      />
      {selecting || saving ? (
        <Glass style={[styles.selectBar, { bottom: insets.bottom + space.md, left: insets.left + space.md, right: insets.right + space.md }]}>
          {saving ? (
            <>
              <ActivityIndicator color={colors.gold} />
              <Text style={styles.selectText}>
                Saving {saving.done} of {saving.total}…
              </Text>
            </>
          ) : (
            <>
              <Pressable onPress={saveAll} hitSlop={8} accessibilityRole="button">
                <Text style={styles.headerAction}>Save all {total}</Text>
              </Pressable>
              <Text style={styles.selectText}>{selected.size ? `${selected.size} selected` : 'Tap photos to select'}</Text>
              <Pressable onPress={saveSelected} disabled={!selected.size} hitSlop={8} accessibilityRole="button">
                <Text style={[styles.headerAction, !selected.size && styles.disabled]}>Save</Text>
              </Pressable>
            </>
          )}
        </Glass>
      ) : null}
    </>
  );
}

// A night's photos open under its own cover: the name in Thelorin, then
// when and where, and how many photos. A past night with photos but no cover
// or featured photo shows its first photo rather than the placeholder (L17).
// The cover runs to the window's edges, under the Duo's side rail; the grid's
// side insets come off it and go on its words instead.
function NightBandHeader({ night, title, total, firstPhoto, topInset, insets, width, onOpenNight }) {
  const sub = [night ? nightWhere(night) : null, photosLine(total)].filter(Boolean).join('. ');
  const cover =
    coverOf(night) || (firstPhoto?.medium ? { url: firstPhoto.medium, focus: { x: 50, y: 50 }, mobileFocus: null, credit: null, source: 'featured' } : null);
  return (
    <View
      style={[
        styles.band,
        {
          marginLeft: -insets.left,
          marginRight: -insets.right,
          paddingTop: topInset + 70,
          paddingLeft: space.lgx + insets.left,
          paddingRight: space.lgx + insets.right
        }
      ]}
    >
      <CoverImage cover={cover} seed={night?.id || title} tone="band" />
      <NightSentence gold size={width >= 600 ? 64 : 48} onPress={night ? onOpenNight : undefined} accessibilityHint="Opens the night">
        {title}
      </NightSentence>
      {sub ? <Text style={styles.bandSub}>{`${sub}. For members only.`}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  band: { paddingBottom: space.gutter, gap: space.sm, overflow: 'hidden', marginBottom: space.xs },
  bandSub: { ...type.callout, color: colors.textMuted },
  tileSelected: { backgroundColor: colors.scrim, borderWidth: 3, borderColor: colors.gold },
  check: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.text,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center'
  },
  checkOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  selectBar: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    paddingHorizontal: space.lg,
    paddingVertical: space.md
  },
  selectText: { ...type.subhead, color: colors.text, flexShrink: 1, textAlign: 'center' },
  disabled: { opacity: 0.4 },
  screen: { flex: 1, backgroundColor: colors.navy },
  count: { ...type.footnote, color: colors.textMuted, padding: space.md },
  more: { marginVertical: space.xl },
  headerAction: { color: colors.gold, fontWeight: '600' }
});
