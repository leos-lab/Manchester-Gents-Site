import { useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { photoSends } from '../../lib/photoSends';
import { colors, radius, space } from '../../theme';
import { Icon } from '../Icon';

// Over a photo that's uploading: how far it's got, and a way to stop it
// (src/lib/photoQueue.js). Nothing once it's up, or for any other photo.
export function UploadProgress({ clientId }) {
  const progress = useSyncExternalStore(photoSends.watch, () => photoSends.progress(clientId));
  if (progress === null) return null;
  const percent = Math.round(progress * 100);
  return (
    <>
      <Pressable
        onPress={() => photoSends.cancel(clientId)}
        hitSlop={8}
        style={styles.cancel}
        accessibilityRole="button"
        accessibilityLabel="Cancel this photo"
      >
        <Icon name="xmark" size={14} color={colors.text} />
      </Pressable>
      <View style={styles.track} pointerEvents="none" accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}>
        <View style={[styles.bar, { width: `${percent}%` }]} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  cancel: {
    position: 'absolute',
    top: space.sm,
    right: space.sm,
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.scrim
  },
  track: { position: 'absolute', left: space.sm, right: space.sm, bottom: space.md, height: 4, borderRadius: radius.pill, backgroundColor: colors.scrim, overflow: 'hidden' },
  bar: { height: 4, borderRadius: radius.pill, backgroundColor: colors.gold }
});
