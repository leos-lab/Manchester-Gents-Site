import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Alert } from '../../../../src/lib/alert';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../../../../src/lib/api';
import { useAuth } from '../../../../src/context/AuthContext';
import { normalise, uploadPhotos } from '../../../../src/lib/gallery';
import { COMPATIBLE_PHOTOS } from '../../../../src/lib/filePart';
import { useSheetPadding } from '../../../../src/lib/layout';
import { Button } from '../../../../src/components/Button';
import { SheetCancel } from '../../../../src/components/SheetCancel';
import { useCoverResolver } from '../../../../src/lib/useCovers';
import { Chip } from '../../../../src/components/Chip';
import { loadCoverPhotos } from '../../../../src/components/admin/coverPhotos';
import {
  CENTRE,
  SOURCES,
  TALL,
  WIDE,
  coverPayload,
  cropBox,
  emptySourceText,
  firstSource,
  parseCoverFocus,
  tapToPoint
} from '../../../../src/components/admin/coverFocus';
import { adminColors } from '../../../../src/components/admin/tokens';
import { colors, radius, space, type } from '../../../../src/theme';

const COLUMNS = 3;
const GAP = 6;
const SHOWN = 15;

// A night's cover, as on the website's night editor (components/admin/CoverPicker.js):
// the chosen photo with a focus point for each crop (wide on computers, tall
// on phones), then photos to choose from: this night, earlier nights at this
// venue, and the night's promo photos (where an upload goes). Nothing changes
// until Save (top right).
//
// From the night's photos (admin/photos), ?photo=<url> (with photoWidth and
// photoHeight when known) opens with that photo chosen.
export default function CoverPicker() {
  const { eventId, photo, photoWidth, photoHeight } = useLocalSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  // Who an uploaded promo photo is credited to (as the website's gallery does).
  const uploaderName = `${user?.name || 'Manchester Gents'}${user?.instagramHandle ? ` @${user.instagramHandle}` : ''}`;
  const { width } = useWindowDimensions();
  const padding = useSheetPadding(space.lg);
  const [event, setEvent] = useState(null);
  const [saved, setSaved] = useState(null); // the cover as stored
  const [cover, setCover] = useState(null); // { url, focus, mobile, label } or null
  const [ratio, setRatio] = useState(Number(photoWidth) && Number(photoHeight) ? Number(photoWidth) / Number(photoHeight) : 1.5);
  const [mode, setMode] = useState('wide');
  const [found, setFound] = useState(null); // { photos, promoGallery, venueCover }
  const [error, setError] = useState(null);
  const [source, setSource] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sheetWidth, setSheetWidth] = useState(null); // the sheet can be narrower than the window (iPad, iPhone Duo)
  // What the night shows until a cover is chosen (as members see it).
  const coverOf = useCoverResolver();

  const load = useCallback(
    async (night) => {
      try {
        const result = await loadCoverPhotos({ eventId, title: night.title, location: night.location, startTime: night.startTime, uploaderName });
        setFound(result);
        setSource((s) => s || firstSource(result.photos));
      } catch (e) {
        setError(e.message);
      }
    },
    [eventId, uploaderName]
  );

  useEffect(() => {
    api.admin
      .event(eventId)
      .then(({ event: e }) => {
        setEvent(e);
        const { focus, mobile } = parseCoverFocus(e.coverFocus);
        const stored = e.coverImageUrl ? { url: e.coverImageUrl, focus, mobile, label: null } : null;
        setSaved(stored);
        setCover(photo ? { url: String(photo), focus: CENTRE, mobile: null, label: `a photo from ${e.title}` } : stored);
        load(e);
      })
      .catch((e) => setError(e.message));
  }, [eventId, photo, load]);

  const inner = (sheetWidth || width) - padding.paddingLeft - padding.paddingRight;
  const focus = cover?.focus || CENTRE;
  const tallFocus = cover?.mobile || focus;
  const active = mode === 'tall' ? tallFocus : focus;
  const wideBox = useMemo(() => cropBox(ratio, WIDE, focus), [ratio, focus]);
  const tallBox = useMemo(() => cropBox(ratio, TALL, tallFocus), [ratio, tallFocus]);
  const changed = JSON.stringify(coverPayload(cover)) !== JSON.stringify(coverPayload(saved));

  const choose = (p) => {
    if (p.width && p.height) setRatio(p.width / p.height);
    setCover({ url: p.full || p.medium || p.thumb, focus: CENTRE, mobile: null, label: p.label });
    setMode('wide');
  };

  const setPoint = (point) => {
    if (!cover) return;
    setCover(mode === 'tall' ? { ...cover, mobile: point } : { ...cover, focus: point });
  };

  const upload = async () => {
    if (!found?.promoGallery) return;
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, ...COMPATIBLE_PHOTOS });
    if (picked.canceled || !picked.assets?.[0]) return;
    setUploading(true);
    try {
      const outcome = await uploadPhotos(found.promoGallery, [picked.assets[0]], undefined, found.promoGallery.uploaderName);
      if (!outcome.succeeded?.[0]) throw new Error(outcome.failed?.[0]?.error || 'The photo didn’t upload.');
      const added = { ...normalise(outcome.succeeded[0]), label: `a promo photo for ${event.title}` };
      setFound((f) => ({ ...f, photos: { ...f.photos, promo: [added, ...f.photos.promo] } }));
      choose(added);
    } catch (e) {
      Alert.alert('Couldn’t upload the photo', e.message);
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const { coverImageUrl, coverFocus } = coverPayload(cover);
      await api.admin.setCover(eventId, coverImageUrl, coverFocus);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.back();
    } catch (e) {
      Alert.alert('Couldn’t change the cover', e.message);
      setSaving(false);
    }
  };

  if (!event) {
    return (
      <View style={[styles.screen, styles.center]}>
        <Stack.Screen options={{ title: 'The cover' }} />
        <SheetCancel />
        {error ? <Text style={styles.hint}>{error}</Text> : <ActivityIndicator color={colors.gold} />}
      </View>
    );
  }

  // The whole photo, as large as fits; a tap moves the dot for the chosen crop.
  const frameHeight = Math.min(inner / ratio, inner * 1.1);
  const frameWidth = frameHeight * ratio;
  const list = (source && found?.photos[source]) || [];
  const shown = showAll ? list : list.slice(0, SHOWN);
  const tile = Math.floor((inner - GAP * (COLUMNS - 1)) / COLUMNS);
  // Without a cover of its own: what members see meanwhile (src/lib/cover.js).
  const meanwhile = coverOf({ ...event, coverImageUrl: null, cover: null });
  const previewHeight = 132;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, padding]}
      contentInsetAdjustmentBehavior="never"
      onLayout={(e) => setSheetWidth(e.nativeEvent.layout.width)}
    >
      <Stack.Screen options={{ title: 'The cover' }} />
      <SheetCancel done={{ label: 'Save', onPress: save, disabled: !changed || saving }} />
      {cover?.url ? (
        <>
          <Pressable
            onPress={(e) => setPoint(tapToPoint(e.nativeEvent.locationX, e.nativeEvent.locationY, frameWidth, frameHeight))}
            style={[styles.frame, { width: frameWidth, height: frameHeight }]}
            accessibilityRole="button"
            accessibilityLabel={`Focus point for the ${mode === 'tall' ? 'tall crop on phones' : 'wide crop on computers'}`}
            accessibilityValue={{ text: `${active.x}% across, ${active.y}% down` }}
            accessibilityHint="Tap the part of the photo that should stay in view."
          >
            <Image
              source={{ uri: cover.url }}
              style={StyleSheet.absoluteFill}
              contentFit="fill"
              onLoad={(e) => e.source?.width && e.source?.height && setRatio(e.source.width / e.source.height)}
            />
            <View pointerEvents="none" style={[styles.crop, mode === 'wide' && styles.cropOn, box(wideBox)]} />
            <View pointerEvents="none" style={[styles.crop, mode === 'tall' && styles.cropOn, box(tallBox)]} />
            <View pointerEvents="none" style={[styles.dot, { left: `${active.x}%`, top: `${active.y}%` }]} />
          </Pressable>
          <View style={styles.chips}>
            <Chip label="Wide, for computers" tone={mode === 'wide' ? 'gold' : 'default'} onPress={() => setMode('wide')} />
            <Chip label="Tall, for phones" tone={mode === 'tall' ? 'gold' : 'default'} onPress={() => setMode('tall')} />
          </View>
          {mode === 'tall' && cover.mobile ? (
            <Pressable onPress={() => setCover({ ...cover, mobile: null })} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.link}>Use the same point as the wide crop</Text>
            </Pressable>
          ) : null}
          <Text style={styles.hint}>Tap what matters. The cover is cropped around the dot: the wide frame on computers, the tall one on phones.</Text>
          <View style={styles.previews} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={[styles.preview, { height: previewHeight, width: Math.min(previewHeight * WIDE, inner - previewHeight * TALL - space.md) }]}>
              <Image
                source={{ uri: cover.url }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                contentPosition={{ left: `${focus.x}%`, top: `${focus.y}%` }}
              />
            </View>
            <View style={[styles.preview, { height: previewHeight, width: previewHeight * TALL }]}>
              <Image
                source={{ uri: cover.url }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                contentPosition={{ left: `${tallFocus.x}%`, top: `${tallFocus.y}%` }}
              />
            </View>
          </View>
          <Text style={styles.hint}>
            {cover.label ? `Chosen: ${cover.label}.` : 'This is the night’s cover now.'}{' '}
            <Text style={styles.remove} onPress={() => setCover(null)} accessibilityRole="button">
              Remove the cover
            </Text>
          </Text>
        </>
      ) : (
        <View style={styles.noCover}>
          <Text style={styles.noCoverText}>
            {meanwhile?.source === 'venue' && meanwhile.from?.title
              ? `No photo chosen yet. Until you choose one, it uses the cover from ${meanwhile.from.title}.`
              : meanwhile?.source === 'club'
                ? 'No photo chosen yet. Until you choose one, it uses the home page photo.'
                : 'No photo chosen yet. Until you choose one, the night shows a plain night-time picture.'}
          </Text>
        </View>
      )}

      <Text style={styles.heading} accessibilityRole="header">
        Choose a photo
      </Text>
      <View style={styles.chips}>
        {SOURCES.map((s) => (
          <Chip
            key={s.key}
            label={found ? `${s.label} ${found.photos[s.key].length}` : s.label}
            tone={source === s.key ? 'gold' : 'default'}
            onPress={() => {
              setSource(s.key);
              setShowAll(false);
            }}
          />
        ))}
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!found && !error ? <ActivityIndicator color={colors.gold} style={styles.loading} /> : null}
      {source === 'promo' && found?.promoGallery ? <Button title="Upload a promo photo" variant="secondary" onPress={upload} loading={uploading} /> : null}
      {found && source && !list.length ? <Text style={styles.hint}>{emptySourceText(source, { location: event.location })}</Text> : null}
      {shown.length ? (
        <View style={styles.grid}>
          {shown.map((p) => {
            const selected = cover?.url && cover.url === (p.full || p.medium || p.thumb);
            return (
              <Pressable
                key={p.id}
                onPress={() => choose(p)}
                style={({ pressed }) => [
                  styles.tile,
                  { width: tile, height: Math.round((tile * 10) / 16) },
                  selected && styles.selected,
                  pressed && styles.pressed
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected: Boolean(selected) }}
                accessibilityLabel={`Use ${p.label}`}
              >
                <Image source={{ uri: p.thumb }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} recyclingKey={p.id} />
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {list.length > shown.length ? (
        <Pressable onPress={() => setShowAll(true)} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.link}>Show all {list.length}</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const box = (b) => ({ left: `${b.left}%`, top: `${b.top}%`, width: `${b.width}%`, height: `${b.height}%` });

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  center: { alignItems: 'center', justifyContent: 'center', padding: space.xl },
  content: { paddingTop: space.md, paddingBottom: space.xxl, gap: space.md },
  heading: { ...type.headline, color: colors.text, marginTop: space.sm },
  hint: { ...type.subhead, color: colors.textMuted },
  error: { ...type.subhead, color: colors.danger },
  link: { ...type.subhead, color: colors.gold, fontWeight: '600' },
  remove: { color: colors.danger, fontWeight: '600' },
  loading: { marginVertical: space.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  frame: { alignSelf: 'center', borderRadius: radius.sm, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.card },
  crop: { position: 'absolute', borderWidth: 1.5, borderColor: adminColors.cropIdle },
  cropOn: { borderColor: colors.gold, borderWidth: 2 },
  dot: {
    position: 'absolute',
    width: 22,
    height: 22,
    marginLeft: -11,
    marginTop: -11,
    borderRadius: radius.pill,
    backgroundColor: colors.gold,
    borderWidth: 2,
    borderColor: colors.navyDeep
  },
  previews: { flexDirection: 'row', gap: space.md, justifyContent: 'center' },
  preview: { borderRadius: radius.sm, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.card },
  noCover: { backgroundColor: colors.card, borderRadius: radius.md, borderCurve: 'continuous', padding: space.lg },
  noCoverText: { ...type.subhead, color: colors.textMuted },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  tile: { borderRadius: radius.sm, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.card },
  selected: { borderWidth: 2, borderColor: colors.gold },
  pressed: { opacity: 0.7 }
});
