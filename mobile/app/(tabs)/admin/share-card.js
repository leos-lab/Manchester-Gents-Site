import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../../../src/lib/alert';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { api, shareImageUrl } from '../../../src/lib/api';
import { SHARE_CARD_LIMITS, shareCardPayload } from '../../../src/lib/curation';
import { useSheetPadding } from '../../../src/lib/layout';
import { useDiscardGuard } from '../../../src/lib/useDiscardGuard';
import { Button } from '../../../src/components/Button';
import { Field } from '../../../src/components/Form';
import { ListGroup, ListRow } from '../../../src/components/ListGroup';
import { SheetCancel } from '../../../src/components/SheetCancel';
import { SheetScrollView } from '../../../src/components/SheetScrollView';
import { colors, radius, space, type } from '../../../src/theme';

const FIELDS = [
  ['photosOgTitle', 'Title'],
  ['photosOgSubtitle', 'Subtitle'],
  ['photosOgDetail', 'Detail line']
];

const DISCARD = 'The link preview keeps its saved words.';

// The night's share card: the picture a link to the event shows in messages
// and social apps (the cover with this text over it). Blank fields use the
// event's own title, subtitle, and date and place.
export default function ShareCard() {
  const { eventId } = useLocalSearchParams();
  const router = useRouter();
  const padding = useSheetPadding(space.lg);
  const [event, setEvent] = useState(null);
  const [form, setForm] = useState(null);
  const [version, setVersion] = useState(() => String(Date.now()));
  const [previewFailed, setPreviewFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.admin
      .event(eventId)
      .then(({ event: e }) => {
        setEvent(e);
        setForm({ photosOgTitle: e.photosOgTitle || '', photosOgSubtitle: e.photosOgSubtitle || '', photosOgDetail: e.photosOgDetail || '' });
      })
      .catch((e) => Alert.alert('Couldn’t load the night', e.message));
  }, [eventId]);

  const defaults = event
    ? {
        photosOgTitle: event.title,
        photosOgSubtitle: event.subtitle || 'A quarterly suited social in Manchester', // as app/events/[slug]/opengraph-image.js
        // As the share image itself writes it when this is left empty.
        // "Tuesday 1 January 2030", no comma, as the image writes it (date-fns 'EEEE d MMMM yyyy').
        photosOgDetail: `${new Date(event.startTime)
          .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' })
          .replace(',', '')}${event.location ? ` at ${event.location}` : ', Manchester'}`
      }
    : {};

  const save = async () => {
    setBusy(true);
    try {
      const { event: saved } = await api.admin.setShareCard(eventId, shareCardPayload(form));
      setEvent((e) => ({ ...e, ...saved }));
      setPreviewFailed(false);
      setVersion(String(Date.now()));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e) {
      Alert.alert('Couldn’t save the link preview', e.message);
    } finally {
      setBusy(false);
    }
  };

  // Closing the sheet: ask first when there are unsaved words.
  const changed = Boolean(event && form) && FIELDS.some(([key]) => (form[key] || '').trim() !== (event[key] || ''));
  const leave = useDiscardGuard(changed, { busy, message: DISCARD });
  const close = () => router.back();

  // The promo photos are a screen of their own: close this sheet first, so
  // they don't open hidden behind it (and Done doesn't then close them).
  const openPromo = () => {
    const open = () => {
      if (!leave()) return;
      router.dismiss();
      router.push(`/gallery/${event.id}?assets=1`);
    };
    if (!changed) return open();
    Alert.alert('Discard your changes?', DISCARD, [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: open }
    ]);
  };

  if (!event || !form) {
    return (
      <View style={[styles.screen, styles.center]}>
        <SheetCancel />
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  return (
    <SheetScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, padding]}
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
    >
      <SheetCancel done={{ label: 'Save', onPress: save, disabled: busy || !changed }} />
      <Text style={styles.hint}>
        {event.isTest
          ? `${event.title} is a test night, so a link to it shows the club’s card, not its own. You can still set the words for when it’s a real night.`
          : `What a link to ${event.title} shows when it’s shared on WhatsApp, Instagram and the like: the night’s cover with these words over it.`}
      </Text>
      <View style={styles.preview}>
        {previewFailed ? (
          <View style={styles.previewError}>
            <Text style={styles.previewErrorText}>The preview didn’t load.</Text>
            <Button
              title="Try again"
              variant="ghost"
              onPress={() => {
                setPreviewFailed(false);
                setVersion(String(Date.now()));
              }}
            />
          </View>
        ) : (
          <Image
            source={{ uri: shareImageUrl(event.slug, version) }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="none"
            transition={200}
            onError={() => setPreviewFailed(true)}
            accessibilityLabel="Link preview"
          />
        )}
      </View>
      {changed ? <Text style={styles.note}>Save to update the preview.</Text> : null}
      {FIELDS.map(([key, label]) => (
        <Field
          key={key}
          label={label}
          value={form[key]}
          onChangeText={(value) => setForm((f) => ({ ...f, [key]: value }))}
          placeholder={defaults[key]}
          maxLength={SHARE_CARD_LIMITS[key]}
          hint={`${(form[key] || '').length} of ${SHARE_CARD_LIMITS[key]}. Leave blank to use: ${defaults[key]}`}
          multiline={key === 'photosOgSubtitle'}
        />
      ))}
      <Button title="Save the link preview" onPress={save} loading={busy} disabled={!changed} />
      <ListGroup title="Promo photos" footer="Photos for posters and posts about the night. Only admins see them, and one can be the cover.">
        <ListRow symbol="photo.on.rectangle" title="Open the promo photos" onPress={busy ? undefined : openPromo} />
      </ListGroup>
      <Button title="Done" variant="ghost" onPress={close} disabled={busy} />
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { paddingTop: space.md, gap: space.md },
  hint: { ...type.subhead, color: colors.textMuted },
  preview: { aspectRatio: 1200 / 630, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.card, justifyContent: 'center' },
  previewError: { alignItems: 'center', padding: space.lg },
  previewErrorText: { ...type.subhead, color: colors.textMuted, textAlign: 'center' },
  note: { ...type.footnote, color: colors.textFaint }
});
