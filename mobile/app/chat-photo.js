import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Alert } from '../src/lib/alert';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Directory, File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { privateImage } from '../src/lib/api';
import { clockTime, dayDivider } from '../src/lib/format';
import { explainSaveBlocked } from '../src/lib/saveBlocked';
import { Icon } from '../src/components/Icon';
import { colors, radius, space, type } from '../src/theme';

const IOS = process.env.EXPO_OS === 'ios';

// A chat photo, full screen: pinch or double-tap to zoom, save to Photos,
// share. Opened from a photo bubble (src/screens/ChatRoom.js) with either a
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
    const dir = new Directory(Paths.cache, 'mg-chat-photos');
    dir.create({ idempotent: true });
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
      Alert.alert('Couldn’t save the photo', e.message);
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    if (busy) return;
    setBusy('share');
    try {
      const file = await download();
      await Share.share(IOS ? { url: file.uri } : { message: 'A photo from Manchester Gents', url: file.uri });
    } catch (e) {
      Alert.alert('Couldn’t share the photo', e.message);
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

  let lastTap = 0;
  const onTap = () => {
    const now = Date.now();
    if (now - lastTap < 300) toggleZoom();
    lastTap = now;
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        ref={setScroller}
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
      {!loaded && !failed ? <ActivityIndicator color={colors.gold} style={styles.spinner} /> : null}
      {failed ? <Text style={styles.failed}>This photo can’t be loaded right now.</Text> : null}

      <View style={[styles.top, { paddingTop: insets.top + space.sm, paddingLeft: insets.left + space.md, paddingRight: insets.right + space.md }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.round} accessibilityRole="button" accessibilityLabel="Close">
          <Icon name="xmark" size={18} color={colors.text} />
        </Pressable>
        {caption ? (
          <Text style={styles.caption} numberOfLines={1}>
            {caption}
          </Text>
        ) : null}
        <View style={styles.round} />
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + space.md, paddingLeft: insets.left + space.lg, paddingRight: insets.right + space.lg }]}>
        <Pressable onPress={share} disabled={!loaded || Boolean(busy)} style={styles.action} accessibilityRole="button" accessibilityLabel="Share">
          {busy === 'share' ? <ActivityIndicator color={colors.text} /> : <Icon name="square.and.arrow.up" size={22} color={colors.text} />}
          <Text style={styles.actionLabel}>Share</Text>
        </Pressable>
        <Pressable onPress={save} disabled={!loaded || Boolean(busy)} style={styles.action} accessibilityRole="button" accessibilityLabel="Save to Photos">
          {busy === 'save' ? <ActivityIndicator color={colors.text} /> : <Icon name="square.and.arrow.down" size={22} color={colors.text} />}
          <Text style={styles.actionLabel}>Save</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  spinner: { position: 'absolute', alignSelf: 'center', top: '50%' },
  failed: { ...type.callout, color: colors.textMuted, position: 'absolute', alignSelf: 'center', top: '50%', paddingHorizontal: space.xl, textAlign: 'center' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  round: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  caption: { ...type.footnote, color: colors.text, flex: 1, textAlign: 'center', fontWeight: '600' },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between' },
  action: {
    minWidth: 64,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: space.sm,
    borderRadius: radius.md,
    backgroundColor: 'rgba(0,0,0,0.45)'
  },
  actionLabel: { ...type.caption, color: colors.text }
});
