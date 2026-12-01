import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { api } from '../../../src/lib/api';
import { useSheetPadding } from '../../../src/lib/layout';
import { Button } from '../../../src/components/Button';
import { Field } from '../../../src/components/Form';
import { ListGroup } from '../../../src/components/ListGroup';
import { DateRow, Heading, SwitchRow } from '../../../src/components/admin/AdminUI';
import { colors, space } from '../../../src/theme';

const slugify = (text) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

function nextSocial() {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  d.setHours(19, 0, 0, 0);
  return d;
}

// Plan a night (no id) or change its details (?id=): the same fields, in the
// same words, as the website's night editor. A new published night notifies
// every member with the app. Switches and date pickers are @expo/ui's.
export default function EventForm() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const gutter = useSheetPadding(space.xl);
  const [loading, setLoading] = useState(Boolean(id));
  const [busy, setBusy] = useState(false);
  const [slugTouched, setSlugTouched] = useState(Boolean(id));
  const [form, setForm] = useState({
    title: '',
    slug: '',
    subtitle: '',
    description: '',
    location: '',
    startTime: nextSocial(),
    endTime: null,
    signupDeadline: null,
    capacity: '',
    galleryUrl: '',
    chatEnabled: true,
    published: false
  });
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  useEffect(() => {
    if (!id) return;
    api.admin
      .event(id)
      .then(({ event }) =>
        setForm({
          title: event.title,
          slug: event.slug,
          subtitle: event.subtitle || '',
          description: event.description || '',
          location: event.location || '',
          startTime: new Date(event.startTime),
          endTime: event.endTime ? new Date(event.endTime) : null,
          signupDeadline: event.signupDeadline ? new Date(event.signupDeadline) : null,
          capacity: event.capacity ? String(event.capacity) : '',
          galleryUrl: event.galleryUrl || '',
          chatEnabled: event.chatEnabled !== false,
          published: event.published
        })
      )
      .catch((e) => Alert.alert('Couldn’t load the night', e.message))
      .finally(() => setLoading(false));
  }, [id]);

  const setTitle = (title) => setForm((f) => ({ ...f, title, slug: slugTouched ? f.slug : slugify(title) }));

  const save = async () => {
    const capacity = form.capacity.trim() ? Number.parseInt(form.capacity, 10) : undefined;
    if (form.title.trim().length < 3) return Alert.alert('Add a name', 'At least 3 characters.');
    if (!/^[a-z0-9-]{3,}$/i.test(form.slug)) return Alert.alert('Check the web address', 'Use letters, numbers and dashes.');
    if (capacity !== undefined && !(capacity > 0)) return Alert.alert('Check how many can come', 'Use a whole number, or leave it empty.');
    if (form.endTime && form.endTime <= form.startTime) return Alert.alert('Check the times', 'The end must be after the start.');
    if (form.galleryUrl.trim() && !/^https?:\/\/\S+$/i.test(form.galleryUrl.trim())) {
      return Alert.alert('Check the gallery link', 'Use a full link starting with https://, or leave it empty.');
    }
    setBusy(true);
    try {
      const fields = {
        title: form.title.trim(),
        slug: form.slug,
        subtitle: form.subtitle.trim(),
        description: form.description.trim(),
        location: form.location.trim(),
        startTime: form.startTime.toISOString(),
        endTime: form.endTime ? form.endTime.toISOString() : '',
        signupDeadline: form.signupDeadline ? form.signupDeadline.toISOString() : '',
        capacity,
        galleryUrl: form.galleryUrl.trim(),
        chatEnabled: form.chatEnabled,
        published: form.published
      };
      if (id) {
        await api.admin.updateEvent(id, fields);
        router.back();
      } else {
        const { event } = await api.admin.createEvent(fields);
        router.replace(`/admin/event/${event.id}`);
      }
    } catch (e) {
      Alert.alert('Couldn’t save the night', e.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.screen, styles.center]}>
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  return (
    // In a form sheet, KeyboardAvoidingView mis-measures and leaves the sheet
    // blank; the scroll view makes room for the keyboard itself.
    <>
      <Stack.Screen options={{ title: id ? 'Details' : 'Plan a night' }} />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.content, gutter]}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <Heading>The night</Heading>
        <Field label="Name" value={form.title} onChangeText={setTitle} placeholder="The January Social" />
        <Field label="A line under the name" value={form.subtitle} onChangeText={set('subtitle')} />
        <Field
          label="Venue"
          hint="The venue’s name, then a comma and the address. The home page’s sentence uses the name."
          value={form.location}
          onChangeText={set('location')}
          placeholder="The Lodge, 3 Hardman Square"
        />
        <Field label="What’s the night like?" value={form.description} onChangeText={set('description')} multiline />

        <ListGroup title="When">
          <DateRow label="Starts" value={form.startTime} onChange={(d) => d && set('startTime')(d)} />
          <DateRow label="Ends" value={form.endTime} onChange={set('endTime')} optional fallback={() => new Date(form.startTime.getTime() + 4 * 3600 * 1000)} />
        </ListGroup>

        <ListGroup title="Places" footer="When it’s full, new sign-ups join the waiting list. Without a close date, sign-ups stay open until the night.">
          <DateRow label="Sign-ups close" value={form.signupDeadline} onChange={set('signupDeadline')} optional fallback={() => form.startTime} />
        </ListGroup>
        <Field
          label="How many can come"
          hint={id && form.capacity ? 'Change it if you need to; it can’t be removed once set.' : 'Leave it empty for no limit.'}
          value={form.capacity}
          onChangeText={set('capacity')}
          keyboardType="number-pad"
          placeholder="No limit"
        />

        <ListGroup title="Who can see it">
          <SwitchRow
            title="Published"
            description={
              id
                ? 'Members can see it and sign up. Turn off to hide it again as a draft.'
                : 'Members can see it and sign up, and everyone with the app gets a notification on their phone.'
            }
            value={form.published}
            onValueChange={set('published')}
          />
          <SwitchRow
            title="Chat for the night"
            description="Everyone going can talk before the night. Off hides it for everyone."
            value={form.chatEnabled}
            onValueChange={set('chatEnabled')}
          />
        </ListGroup>

        <Heading>More options</Heading>
        <Field
          label="Web address"
          hint={`manchestergents.com/events/${form.slug || '…'}`}
          value={form.slug}
          onChangeText={(v) => {
            setSlugTouched(true);
            set('slug')(slugify(v));
          }}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Field
          label="Link to an outside gallery, if there is one"
          hint="Only to use another night’s photo gallery. Leave it empty for this night’s own."
          value={form.galleryUrl}
          onChangeText={set('galleryUrl')}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          placeholder="Optional"
        />

        <Button title={id ? 'Save changes' : form.published ? 'Publish the night' : 'Save as a draft'} onPress={save} loading={busy} />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { padding: space.xl, gap: space.lg, paddingBottom: space.xxl }
});
