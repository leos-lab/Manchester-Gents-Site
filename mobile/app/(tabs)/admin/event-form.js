import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../../../src/lib/alert';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { api } from '../../../src/lib/api';
import { useSheetPadding } from '../../../src/lib/layout';
import { Button } from '../../../src/components/Button';
import { EmptyState } from '../../../src/components/EmptyState';
import { Field } from '../../../src/components/Form';
import { ListGroup } from '../../../src/components/ListGroup';
import { DateRow, Heading, SwitchRow } from '../../../src/components/admin/AdminUI';
import { SheetCancel } from '../../../src/components/SheetCancel';
import { SheetScrollView } from '../../../src/components/SheetScrollView';
import { colors, space, type } from '../../../src/theme';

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
  // pane=nights: planned from the Nights list, so the new night opens there.
  const { id, pane } = useLocalSearchParams();
  const router = useRouter();
  const gutter = useSheetPadding(space.xl);
  const [loading, setLoading] = useState(Boolean(id));
  // Couldn't load the night: no form, so its defaults can't be saved over it.
  const [loadError, setLoadError] = useState(null);
  const [attempt, setAttempt] = useState(0);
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
  const set = (key) => (value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: null } : e));
  };
  // What was loaded (or the blank form), to tell whether anything changed
  // and whether Published was switched.
  const [initial, setInitial] = useState(null);
  const [errors, setErrors] = useState({});
  const [memberCount, setMemberCount] = useState(null); // for the publish question
  useEffect(() => {
    if (id) return;
    api.admin
      .overview()
      .then((o) => setMemberCount(o.memberCount ?? null))
      .catch(() => {});
  }, [id]);
  const scroller = useRef(null);
  const positions = useRef({});
  const at = (key) => ({ onLayout: (e) => (positions.current[key] = e.nativeEvent.layout.y) });

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setLoadError(null);
    api.admin
      .event(id)
      .then(({ event }) => {
        const loaded = {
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
        };
        setForm(loaded);
        setInitial(loaded);
      })
      .catch((e) => setLoadError(e.message))
      .finally(() => setLoading(false));
  }, [id, attempt]);

  // A new night starts from the blank form.
  const [blank] = useState(form);
  const baseline = id ? initial : blank;
  const dirty = Boolean(baseline) && serialise(form) !== serialise(baseline);

  const setTitle = (title) => {
    setForm((f) => ({ ...f, title, slug: slugTouched ? f.slug : slugify(title) }));
    setErrors((e) => (e.title || e.slug ? { ...e, title: null, slug: null } : e));
  };

  // Cancel (and the drag-down, which is blocked while there are changes).
  const close = () => {
    if (!dirty) return router.back();
    Alert.alert(id ? 'Discard your changes?' : 'Discard this night?', id ? 'The night keeps its saved details.' : 'Nothing has been saved yet.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => router.back() }
    ]);
  };

  // Each problem shows under its field, and the form scrolls to the first.
  const check = () => {
    const capacity = form.capacity.trim() ? Number.parseInt(form.capacity, 10) : undefined;
    const found = {};
    if (form.title.trim().length < 3) found.title = 'Add a name of at least 3 characters.';
    if (!/^[a-z0-9-]{3,}$/i.test(form.slug)) found.slug = 'Use at least 3 letters, numbers and dashes.';
    if (capacity !== undefined && !(capacity > 0)) found.capacity = 'Use a whole number, or leave it empty.';
    if (form.endTime && form.endTime <= form.startTime) found.endTime = 'The end must be after the start.';
    if (form.galleryUrl.trim() && !/^https?:\/\/\S+$/i.test(form.galleryUrl.trim()))
      found.galleryUrl = 'Use a full link starting with https://, or leave it empty.';
    setErrors(found);
    const first = ['title', 'endTime', 'capacity', 'slug', 'galleryUrl'].find((key) => found[key]);
    if (first) scroller.current?.scrollTo({ y: Math.max(0, (positions.current[first] ?? 0) - space.lg), animated: true });
    return first ? null : { capacity };
  };

  // Publishing tells every member with the app; unpublishing hides the
  // night again. Both ask first, as the night page's buttons do.
  const save = () => {
    if (id && !initial) return; // the night never loaded
    const ok = check();
    if (!ok) return;
    const wasPublished = Boolean(id && initial?.published);
    if (form.published && !wasPublished) {
      const name = form.title.trim();
      // Only a new night that's published straight away sends the
      // notification (POST /api/events); publishing a draft later doesn't.
      const who = id
        ? 'Members will see it on the site and in the app and can say they’re coming straight away. No notification is sent.'
        : `Members will see it on the site and in the app and can say they’re coming straight away. Every member with the app gets a notification on their phone${memberCount ? ` (the club has ${memberCount} members)` : ''}.`;
      Alert.alert(`Publish ${name}?`, who, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Publish', onPress: () => persist(ok.capacity) }
      ]);
      return;
    }
    if (!form.published && wasPublished) {
      Alert.alert(`Unpublish ${form.title.trim()}?`, 'It goes back to being a draft: members can’t see it or say they’re coming until you publish it again.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Unpublish', style: 'destructive', onPress: () => persist(ok.capacity) }
      ]);
      return;
    }
    persist(ok.capacity);
  };

  const persist = async (capacity) => {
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
        // With pane, the night's page moves beside the list when there's
        // room (useCollapseIntoSplit in app/(tabs)/admin/event/[id].js).
        router.replace({ pathname: '/admin/event/[id]', params: pane ? { id: event.id, pane } : { id: event.id } });
      }
    } catch (e) {
      Alert.alert('Couldn’t save the night', e.message);
    } finally {
      setBusy(false);
    }
  };

  const saveLabel = id ? 'Save' : form.published ? 'Publish' : 'Save';

  if (loadError) {
    return (
      <View style={[styles.screen, styles.center]}>
        <Stack.Screen options={{ title: 'Details' }} />
        <SheetCancel />
        <EmptyState symbol="exclamationmark.triangle" title="Can’t load the night" message={loadError}>
          <Button title="Try again" variant="secondary" onPress={() => setAttempt((n) => n + 1)} />
        </EmptyState>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={[styles.screen, styles.center]}>
        <Stack.Screen options={{ title: id ? 'Details' : 'Plan a night' }} />
        <SheetCancel />
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  return (
    // In a form sheet, KeyboardAvoidingView mis-measures and leaves the sheet
    // blank; the scroll view makes room for the keyboard itself.
    <>
      {/* With changes, the sheet can't be dragged away: Cancel asks first. */}
      <Stack.Screen options={{ title: id ? 'Details' : 'Plan a night', gestureEnabled: !dirty && !busy }} />
      <SheetCancel onPress={close} done={{ label: busy ? 'Saving' : saveLabel, onPress: save, disabled: busy }} />
      <SheetScrollView
        ref={scroller}
        style={styles.screen}
        contentContainerStyle={[styles.content, gutter]}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <Heading>The night</Heading>
        <View {...at('title')}>
          <Field label="Name" value={form.title} onChangeText={setTitle} placeholder="The January Social" error={errors.title} />
        </View>
        <Field label="A line under the name" value={form.subtitle} onChangeText={set('subtitle')} />
        <Field
          label="Venue"
          hint="The venue’s name, then a comma and the address. The home page’s sentence uses the name."
          value={form.location}
          onChangeText={set('location')}
          placeholder="The Lodge, 3 Hardman Square"
        />
        <Field label="What’s the night like?" value={form.description} onChangeText={set('description')} multiline />

        <View {...at('endTime')} style={styles.group}>
          <ListGroup title="When">
            <DateRow
              label="Starts"
              value={form.startTime}
              onChange={(d) => {
                if (!d) return;
                set('startTime')(d);
                setErrors((e) => (e.endTime ? { ...e, endTime: null } : e));
              }}
            />
            <DateRow
              label="Ends"
              value={form.endTime}
              onChange={set('endTime')}
              optional
              fallback={() => new Date(form.startTime.getTime() + 4 * 3600 * 1000)}
            />
          </ListGroup>
          {errors.endTime ? <Text style={styles.error}>{errors.endTime}</Text> : null}
        </View>

        <ListGroup title="Places" footer="When it’s full, new sign-ups join the waiting list. Without a close date, sign-ups stay open until the night.">
          <DateRow label="Sign-ups close" value={form.signupDeadline} onChange={set('signupDeadline')} optional fallback={() => form.startTime} />
        </ListGroup>
        <View {...at('capacity')}>
          <Field
            label="How many can come"
            hint={id && form.capacity ? 'Change it if you need to; it can’t be removed once set.' : 'Leave it empty for no limit.'}
            value={form.capacity}
            onChangeText={set('capacity')}
            keyboardType="number-pad"
            placeholder="No limit"
            error={errors.capacity}
          />
        </View>

        <ListGroup title="Who can see it">
          <SwitchRow
            title="Published"
            description={
              id
                ? initial?.published
                  ? 'Members can see it and say they’re coming. Turn off to hide it again as a draft.'
                  : 'Members can see it and say they’re coming. You’ll be asked before it’s published.'
                : 'Members can see it and say they’re coming, and everyone with the app gets a notification on their phone. You’ll be asked before it goes out.'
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
        <View {...at('slug')}>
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
            error={errors.slug}
          />
        </View>
        <View {...at('galleryUrl')}>
          <Field
            label="Link to an outside gallery, if there is one"
            hint="Only to use another night’s photo gallery. Leave it empty for this night’s own."
            value={form.galleryUrl}
            onChangeText={set('galleryUrl')}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="Optional"
            error={errors.galleryUrl}
          />
        </View>

        <Button title={id ? 'Save changes' : form.published ? 'Publish the night' : 'Save as a draft'} onPress={save} loading={busy} />
        <Button title="Cancel" variant="ghost" onPress={close} disabled={busy} />
      </SheetScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { padding: space.xl, gap: space.lg, paddingBottom: space.xxl },
  group: { gap: space.xs + space.xxs },
  error: { ...type.footnote, color: colors.danger, marginHorizontal: space.xs }
});

// The form's values as text, to compare with what was loaded.
function serialise(form) {
  return JSON.stringify(form, (key, value) => (value instanceof Date ? value.getTime() : value));
}
