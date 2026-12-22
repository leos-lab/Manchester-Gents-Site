import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { api } from '../lib/api';
import { loadPhotos } from '../lib/gallery';
import { BackupImage } from './BackupImage';
import { colors, PHOTO_TILE_POSITION, radius, space, type } from '../theme';

// A row of the event's latest photos that opens the full gallery.
export function GalleryStrip({ eventId, onOpen }) {
  const [photos, setPhotos] = useState(null);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .gallery(eventId)
      .then(({ gallery }) => loadPhotos(gallery, 1))
      .then((result) => {
        if (cancelled) return;
        setPhotos(result.photos.slice(0, 10));
        setTotal(result.total);
      })
      .catch(() => !cancelled && setPhotos([]));
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  if (!photos) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">From the night</Text>
        <Pressable onPress={onOpen} hitSlop={10} accessibilityRole="button">
          <Text style={styles.link}>{photos.length ? (total ? `See all ${total}` : 'See them all') : 'Add yours'}</Text>
        </Pressable>
      </View>
      {photos.length ? (
        <FlatList
          horizontal
          data={photos}
          keyExtractor={(p) => p.id}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.row}
          renderItem={({ item }) => (
            <Pressable onPress={onOpen} accessibilityRole="imagebutton" accessibilityLabel="Open gallery">
              <BackupImage uri={item.thumb} backupUri={item.backupThumb} style={styles.thumb} contentFit="cover" contentPosition={PHOTO_TILE_POSITION} transition={120} />
            </Pressable>
          )}
        />
      ) : (
        <Text style={styles.empty}>The photos aren’t up yet. Took some on the night? Add them to the gallery.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.md },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { ...type.title2, color: colors.text },
  link: { ...type.subhead, color: colors.gold, fontWeight: '600' },
  row: { gap: space.sm },
  thumb: { width: 120, height: 150, borderRadius: radius.xs, borderCurve: 'continuous', backgroundColor: colors.card },
  empty: { ...type.subhead, color: colors.textMuted, lineHeight: 22 }
});
