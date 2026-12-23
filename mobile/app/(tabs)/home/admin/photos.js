import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, PixelRatio, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Alert } from '../../../../src/lib/alert';
import { Stack, useFocusEffect, useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../../../src/lib/api';
import { loadPhotos, openViewerSession } from '../../../../src/lib/gallery';
import { photosLine } from '../../../../src/lib/nights';
import { MAX_FEATURED, featuredPhotos, featuredRank, toggleFeatured } from '../../../../src/lib/curation';
import { BackupImage } from '../../../../src/components/BackupImage';
import { lines } from '../../../../src/components/admin/overview';
import { Button } from '../../../../src/components/Button';
import { Content } from '../../../../src/components/Content';
import { EmptyState } from '../../../../src/components/EmptyState';
import { Icon } from '../../../../src/components/Icon';
import { colors, radius, space, type, PHOTO_TILE_POSITION, WIDE_BREAKPOINT } from '../../../../src/theme';

const GAP = 2;
const STRIP = 72;

// A night's photos for admins: feature the ones members see first (home page
// mosaic and the event page, in the order featured), use one as the cover, or
// hide one from the gallery. Tap the star to feature; tap a photo for the rest.
export default function AdminPhotos() {
  const { eventId } = useLocalSearchParams();
  const router = useRouter();
  const { width, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [event, setEvent] = useState(null);
  const [gallery, setGallery] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [featured, setFeatured] = useState([]);
  const saved = useRef([]); // the featured list the server last accepted
  const shownFeatured = useRef([]); // the list on screen, between renders
  shownFeatured.current = featured;
  const waiting = useRef(null); // the newest list still to save, if any
  const saving = useRef(false);
  const [open, setOpen] = useState(null); // the photo shown with its actions
  const [hiding, setHiding] = useState(false);

  const columns = width >= WIDE_BREAKPOINT ? 5 : 3;
  const tile = Math.floor((width - insets.left - insets.right - GAP * (columns - 1)) / columns);
  const sharp = tile * PixelRatio.get() > 420;

  const loadFirst = useCallback(async () => {
    try {
      const [{ event: e }, { gallery: g }] = await Promise.all([api.admin.event(eventId), api.gallery(eventId)]);
      setEvent(e);
      setFeatured(e.featuredPhotoIds || []);
      saved.current = e.featuredPhotoIds || [];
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
  }, [eventId]);

  useEffect(() => {
    loadFirst();
  }, [loadFirst]);

  // Back from choosing the cover: show which photo it is now.
  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      api.admin
        .event(eventId)
        .then(({ event: e }) => setEvent(e))
        .catch(() => {});
    }, [eventId])
  );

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

  // Saves straight away, one save at a time, so quick taps can't land out
  // of order: taps made while one is saving are sent together once it's
  // done (the newest list). If a save fails, the screen goes back to the
  // last list the server accepted, and taps waiting on it are dropped.
  const saveFeatured = async (next) => {
    setFeatured(next);
    shownFeatured.current = next;
    waiting.current = next;
    if (saving.current) return;
    saving.current = true;
    try {
      while (waiting.current) {
        const list = waiting.current;
        waiting.current = null;
        try {
          await api.admin.setFeaturedPhotos(eventId, list);
          saved.current = list;
        } catch (e) {
          waiting.current = null;
          setFeatured(saved.current);
          shownFeatured.current = saved.current;
          Alert.alert('Couldn’t save the featured photos', e.message);
        }
      }
    } finally {
      saving.current = false;
    }
  };

  const toggle = (photo) => {
    if (!shownFeatured.current.includes(photo.id) && shownFeatured.current.length >= MAX_FEATURED) {
      Alert.alert(`Up to ${MAX_FEATURED} featured photos`, 'Stop featuring one to feature another.');
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    saveFeatured(toggleFeatured(shownFeatured.current, photo.id));
  };

  const chooseAsCover = (photo) =>
    router.push({
      pathname: '/home/admin/cover',
      params: {
        eventId,
        current: event?.coverImageUrl || '',
        photo: photo.full || photo.medium,
        photoWidth: photo.width ? String(photo.width) : '',
        photoHeight: photo.height ? String(photo.height) : ''
      }
    });

  const hide = (photo) =>
    Alert.alert('Hide this photo?', 'It’s taken out of the gallery for everyone. The original stays on the photo server.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Hide photo',
        style: 'destructive',
        onPress: async () => {
          setHiding(true);
          try {
            await api.admin.hidePhoto(photo.id);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            setPhotos((list) => list.filter((p) => p.id !== photo.id));
            setTotal((n) => Math.max(0, n - 1));
            setOpen(null);
            const now = shownFeatured.current;
            if (now.includes(photo.id)) saveFeatured(now.filter((id) => id !== photo.id));
          } catch (e) {
            Alert.alert('Couldn’t hide the photo', e.message);
          } finally {
            setHiding(false);
          }
        }
      }
    ]);

  // The header's back button (and the swipe) close an open photo first, back
  // to the grid where it was, rather than leaving Photos altogether.
  usePreventRemove(Boolean(open), () => setOpen(null));

  // "5 featured" shows five: featured photos further down the gallery than
  // the first page are loaded too (a few pages at most).
  const extraPages = useRef(0);
  const missingFeatured = featured.some((id) => !photos.some((p) => p.id === id));
  useEffect(() => {
    if (!missingFeatured || !hasMore || loading || extraPages.current >= 8) return;
    extraPages.current += 1;
    loadMore();
  }, [missingFeatured, hasMore, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  const isCover = (p) => Boolean(event?.coverImageUrl) && [p.full, p.medium, p.original, p.thumb].includes(event.coverImageUrl);

  // One photo, large, with its actions (the same steps on iOS and Android).
  // The grid stays mounted underneath, hidden, so going back keeps its place.
  let panel = null;
  if (open) {
    const rank = featuredRank(featured, open.id);
    const ratio = open.width && open.height ? open.height / open.width : 3 / 4;
    const inner = Math.min(width - insets.left - insets.right - space.lg * 2, 720);
    // Short enough that who shared it and the first button show without scrolling.
    const photoHeight = Math.min(inner * ratio, inner * 1.25, windowHeight * 0.5);
    panel = (
      <ScrollView style={styles.screen} contentInsetAdjustmentBehavior="automatic">
        <Content style={styles.panel}>
          <Pressable
            onPress={() => {
              openViewerSession(
                photos,
                Math.max(
                  0,
                  photos.findIndex((p) => p.id === open.id)
                )
              );
              router.push('/photos');
            }}
            accessibilityRole="imagebutton"
            accessibilityLabel="Open full size"
          >
            <BackupImage uri={open.medium} backupUri={open.backupMedium} style={[styles.large, { width: inner, height: photoHeight }]} contentFit="contain" />
          </Pressable>
          <Text style={styles.meta}>
            {lines(
              open.uploaderName ? `Shared by ${open.uploaderName}.` : null,
              rank ? `Featured ${rank} of ${featured.length}.` : null,
              isCover(open) ? 'This is the cover.' : null
            )}
          </Text>
          <Button title={rank ? 'Stop featuring' : 'Feature this photo'} onPress={() => toggle(open)} variant={rank ? 'secondary' : 'primary'} />
          <Button title="Use as cover" variant="secondary" onPress={() => chooseAsCover(open)} />
          <Button title="Hide from the gallery" variant="danger" onPress={() => hide(open)} loading={hiding} />
          <Button title="Back to photos" variant="ghost" onPress={() => setOpen(null)} />
        </Content>
      </ScrollView>
    );
  }

  const strip = featuredPhotos(photos, featured);

  return (
    <>
      <Stack.Screen options={{ title: open ? 'Photo' : 'Photos' }} />
      <FlatList
        key={columns}
        style={[styles.screen, open && styles.hidden]}
        contentInsetAdjustmentBehavior="automatic"
        data={photos}
        numColumns={columns}
        keyExtractor={(p) => p.id}
        extraData={featured}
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
          photos.length ? (
            <View style={styles.header}>
              <Text style={styles.intro}>
                {featured.length
                  ? `${featured.length} featured: members see these first, in this order, on the home page and the night’s page.`
                  : 'None featured: members see the latest uploads first. Tap ☆ on a photo to feature it.'}
              </Text>
              {strip.length ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
                  {strip.map((p, i) => (
                    <Pressable key={p.id} onPress={() => setOpen(p)} accessibilityRole="imagebutton" accessibilityLabel={`Featured photo ${i + 1}`}>
                      <BackupImage uri={p.thumb} backupUri={p.backupThumb} style={styles.stripTile} contentFit="cover" contentPosition={PHOTO_TILE_POSITION} />
                      <Text style={styles.stripRank}>{i + 1}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
              <Text style={styles.count}>{photosLine(total)}</Text>
            </View>
          ) : null
        }
        renderItem={({ item, index }) => {
          const rank = featuredRank(featured, item.id);
          return (
            <Pressable
              onPress={() => setOpen(item)}
              accessibilityRole="imagebutton"
              accessibilityLabel={`Photo ${index + 1}${rank ? `, featured ${rank}` : ''}${isCover(item) ? ', the cover' : ''}`}
              accessibilityHint="Opens the photo with feature, cover and hide"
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
              {rank ? <View pointerEvents="none" style={styles.featuredFrame} /> : null}
              {isCover(item) ? (
                <View pointerEvents="none" style={styles.coverBadge}>
                  <Text style={styles.coverText}>Cover</Text>
                </View>
              ) : null}
              <Pressable
                onPress={() => toggle(item)}
                hitSlop={8}
                style={[styles.star, rank && styles.starOn]}
                accessibilityRole="button"
                accessibilityLabel={rank ? `Stop featuring photo ${index + 1}` : `Feature photo ${index + 1}`}
              >
                {rank ? <Text style={styles.rank}>{rank}</Text> : <Icon name="star.fill" size={13} color={colors.text} />}
              </Pressable>
            </Pressable>
          );
        }}
        ListFooterComponent={loading && photos.length ? <ActivityIndicator color={colors.gold} style={styles.more} /> : null}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={colors.gold} style={styles.more} />
          ) : error ? (
            <EmptyState symbol="photo.on.rectangle.angled" title="Photos unavailable" message={error}>
              <Button title="Try again" variant="secondary" onPress={loadFirst} />
            </EmptyState>
          ) : (
            <EmptyState symbol="camera" title="No photos yet" message="Photos members share from the night appear here." />
          )
        }
      />
      {panel}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  hidden: { display: 'none' },
  header: { gap: space.md, paddingVertical: space.md },
  intro: { ...type.subhead, color: colors.textMuted, paddingHorizontal: space.md },
  count: { ...type.footnote, color: colors.textFaint, paddingHorizontal: space.md },
  strip: { gap: space.sm, paddingHorizontal: space.md },
  stripTile: { width: STRIP, height: STRIP, borderRadius: radius.sm, borderWidth: 2, borderColor: colors.gold },
  stripRank: {
    position: 'absolute',
    left: 4,
    top: 4,
    minWidth: 20,
    textAlign: 'center',
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.gold,
    color: colors.navy,
    ...type.caption,
    fontWeight: '700'
  },
  featuredFrame: { ...StyleSheet.absoluteFill, borderWidth: 3, borderColor: colors.gold },
  star: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(20, 29, 41, 0.55)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  starOn: { backgroundColor: colors.gold },
  rank: { ...type.footnote, color: colors.navy, fontWeight: '700' },
  coverBadge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    paddingHorizontal: 6,
    paddingVertical: space.xxs,
    borderRadius: radius.xs,
    backgroundColor: 'rgba(20, 29, 41, 0.7)'
  },
  coverText: { ...type.caption2, color: colors.gold, fontWeight: '700' },
  more: { marginVertical: space.xl },
  panel: { padding: space.lg, gap: space.md, paddingBottom: space.tabBarClearance, alignItems: 'stretch' },
  large: { alignSelf: 'center', borderRadius: radius.md, backgroundColor: colors.card },
  meta: { ...type.subhead, color: colors.textMuted, textAlign: 'center' }
});
