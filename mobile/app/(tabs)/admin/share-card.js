import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { api, shareImageUrl } from '../../../src/lib/api';
import { SHARE_CARD_LIMITS, shareCardPayload } from '../../../src/lib/curation';
import { useSheetPadding } from '../../../src/lib/layout';
import { Button } from '../../../src/components/Button';
import { Field } from '../../../src/components/Form';
import { ListGroup, ListRow } from '../../../src/components/ListGroup';
import { colors, radius, space, type } from '../../../src/theme';

const FIELDS = [
  ['photosOgTitle', 'Title'],
  ['photosOgSubtitle', 'Subtitle'],
  ['photosOgDetail', 'Detail line']
];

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
        photosOgSubtitle: event.subtitle || 'Relaxed nights out at The Lodge', // as app/events/[slug]/opengraph-image.js
        // As the share image itself writes it when this is left empty.
        photosOgDetail: `${new Date(event.startTime).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} at ${event.location || 'The Lodge, Manchester'}`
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

  if (!event || !form) {
    return (
      <View style={[styles.screen, styles.center]}>
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  const changed = FIELDS.some(([key]) => (form[key] || '').trim() !== (event[key] || ''));

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, padding]}
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.hint}>What a link to {event.title} shows when it’s shared on WhatsApp, Instagram and the like. It uses the night’s cover.</Text>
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
        <ListRow symbol="photo.on.rectangle" title="Open the promo photos" onPress={() => router.push(`/gallery/${event.id}?assets=1`)} />
      </ListGroup>
      <Button title="Done" variant="ghost" onPress={() => router.back()} disabled={busy} />
    </ScrollView>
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
