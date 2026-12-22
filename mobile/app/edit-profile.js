import { useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../src/lib/alert';
import { REFERENCE_PHOTO_TEXT } from '../src/lib/copy';
import { useLocalSearchParams, usePreventRemove, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { useAuth } from '../src/context/AuthContext';
import { api, privateImage } from '../src/lib/api';
import { pickImage } from '../src/lib/pickImage';
import { useSheetPadding } from '../src/lib/layout';
import { Button } from '../src/components/Button';
import { Field, SectionTitle, ToggleRow } from '../src/components/Form';
import { SheetCancel } from '../src/components/SheetCancel';
import { SheetScrollView } from '../src/components/SheetScrollView';
import { colors, radius, space, type } from '../src/theme';

// Everything the website's profile page edits: names, how we reach you, the
// private reference photo, plus the bio and Instagram handle members see.
export default function EditProfile() {
  const router = useRouter();
  const { user, updateUser } = useAuth();
  const gutter = useSheetPadding(space.xl);
  const [initial] = useState(() => ({
    firstName: user?.firstName || '',
    lastName: user?.lastName || '',
    preferredName: user?.preferredName || '',
    shareFirstName: user?.shareFirstName !== false,
    instagram: user?.instagram?.handle || '',
    phoneNumber: user?.phoneNumber || '',
    preferredContactMethod: user?.preferredContactMethod || '',
    bio: user?.bio || ''
  }));
  const [form, setForm] = useState(initial);
  const [photo, setPhoto] = useState(null); // newly uploaded { uri, ref }
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false); // saved, or changes discarded
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  // Cancel, the swipe down and Android's back all ask before throwing away
  // changes (the swipe down is held while there are any).
  const dirty = Boolean(photo) || Object.keys(initial).some((key) => form[key] !== initial[key]);
  const allowLeave = usePreventRemove(dirty && !leaving, ({ repeat }) => {
    Alert.alert('Discard your changes?', 'What you’ve changed won’t be saved.', [
      { text: 'Keep editing', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          setLeaving(true);
          repeat();
        }
      }
    ]);
  });

  const changePhoto = async () => {
    const asset = await pickImage({
      title: 'Reference photo',
      message: REFERENCE_PHOTO_TEXT
    });
    if (!asset) return;
    setUploading(true);
    try {
      const { url } = await api.uploadReferencePhoto(asset);
      setPhoto({ uri: asset.uri, ref: url });
    } catch (e) {
      Alert.alert('Upload failed', e.message);
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (busy) return;
    if (!form.firstName.trim() || !form.lastName.trim()) {
      Alert.alert('Add your name', 'Your first and last name are needed.');
      return;
    }
    if (!form.shareFirstName && !form.preferredName.trim()) {
      Alert.alert('Add a preferred name', 'If you hide your real name, members need a name to see instead.');
      return;
    }
    setBusy(true);
    try {
      const changes = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        preferredName: form.preferredName.trim() || null,
        shareFirstName: form.shareFirstName,
        phoneNumber: form.phoneNumber.trim() || null,
        preferredContactMethod: form.preferredContactMethod.trim() || null,
        bio: form.bio.trim() || null
      };
      const handle = form.instagram.trim().replace(/^@/, '');
      // An emptied field removes the handle (null); otherwise only a change is sent.
      if (!handle && user?.instagram?.handle) changes.instagramHandle = null;
      else if (handle && handle !== user?.instagram?.handle) changes.instagramHandle = handle;
      if (photo) changes.referencePhoto = photo.ref;
      // The reply is the saved member: no second request that could fail
      // after the save went through.
      const { me } = await api.updateMe(changes);
      await updateUser(me);
      // Saved: close with a tick of haptics, no alert to dismiss first (L4).
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setLeaving(true);
      allowLeave();
      router.back();
    } catch (e) {
      Alert.alert('Couldn’t save', e.message);
    } finally {
      setBusy(false);
    }
  };

  const photoSource = photo ? { uri: photo.uri } : privateImage(user?.referencePhotoUrl);

  // ?focus=phone (and so on) from a "Change" on Profile: open at that field,
  // with the keyboard up for it (M7).
  // The jump waits for the sheet to finish opening: done during the first
  // layout, the native switch kept its old frame, 80pt below its row (N1).
  // The field is focused from code after that, not with autoFocus, so its
  // keyboard Done bar is there too (N2: the phone pad has no other way out).
  const { focus } = useLocalSearchParams();
  const scroller = useRef(null);
  const positions = useRef({});
  const inputs = { name: useRef(null), phone: useRef(null), contact: useRef(null) };
  const at = (key) => ({ onLayout: (e) => (positions.current[key] = e.nativeEvent.layout.y) });
  useEffect(() => {
    if (!focus) return undefined;
    const timer = setTimeout(() => {
      const y = positions.current[focus];
      if (y != null) scroller.current?.scrollTo({ y: Math.max(0, y - space.lg), animated: false });
      requestAnimationFrame(() => inputs[focus]?.current?.focus());
    }, 450);
    return () => clearTimeout(timer);
    // inputs holds refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);
  // A field being typed in, kept clear of the keyboard and its Done bar (F4):
  // in a form sheet the automatic keyboard inset doesn't cover the bar.
  const reveal = (key) => () =>
    setTimeout(() => {
      const y = positions.current[key];
      if (y != null) scroller.current?.scrollTo({ y: Math.max(0, y - space.xxl * 2), animated: true });
    }, 320);

  return (
    // In a form sheet, KeyboardAvoidingView mis-measures and leaves the sheet
    // blank; the scroll view makes room for the keyboard itself.
    <>
      <SheetCancel done={{ label: busy ? 'Saving' : 'Save', onPress: save, disabled: busy || uploading }} />
      <SheetScrollView
        ref={scroller}
        style={styles.screen}
        contentContainerStyle={[styles.content, gutter]}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <SectionTitle>About you</SectionTitle>
        <View style={styles.row} {...at('name')}>
          <Field ref={inputs.name} style={styles.flex} label="First name" value={form.firstName} onChangeText={set('firstName')} maxLength={60} />
          <Field style={styles.flex} label="Last name" value={form.lastName} onChangeText={set('lastName')} maxLength={60} />
        </View>
        <ToggleRow
          title="Show my full name to members"
          description="Off: members see only your preferred name."
          value={form.shareFirstName}
          onValueChange={set('shareFirstName')}
        />
        <View {...at('preferred')}>
          <Field
            label="Preferred name"
            hint="What other members call you."
            value={form.preferredName}
            onChangeText={set('preferredName')}
            maxLength={60}
            onFocus={reveal('preferred')}
          />
        </View>
        <View {...at('bio')}>
          <Field
            label="Bio"
            hint={`Members see it on your profile. ${form.bio.length} of 300 characters.`}
            value={form.bio}
            onChangeText={set('bio')}
            maxLength={300}
            multiline
            placeholder="A line about you"
            onFocus={reveal('bio')}
          />
        </View>

        <SectionTitle>Staying in touch</SectionTitle>
        <View {...at('instagram')}>
          <Field
            label="Instagram"
            value={form.instagram}
            onChangeText={set('instagram')}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="@yourhandle"
            maxLength={31}
            onFocus={reveal('instagram')}
          />
        </View>
        <View {...at('phone')}>
          <Field
            ref={inputs.phone}
            label="Phone number"
            hint="Only the team sees this."
            value={form.phoneNumber}
            onChangeText={set('phoneNumber')}
            keyboardType="phone-pad"
            autoComplete="tel"
            maxLength={30}
            onFocus={reveal('phone')}
          />
        </View>
        <View {...at('contact')}>
          <Field
            label="Other way to reach you"
            hint="Optional. For example, if you’re not on Instagram."
            value={form.preferredContactMethod}
            onChangeText={set('preferredContactMethod')}
            maxLength={120}
            ref={inputs.contact}
            onFocus={reveal('contact')}
          />
        </View>
        <Text style={styles.hint}>Email: {user?.email}. Contact the team to change it.</Text>

        <View {...at('reference')}>
          <SectionTitle>Reference photo (only the team sees this)</SectionTitle>
        </View>
        <Text style={styles.hint}>{REFERENCE_PHOTO_TEXT}</Text>
        <Pressable
          onPress={changePhoto}
          disabled={uploading}
          style={styles.photo}
          accessibilityRole="button"
          accessibilityLabel={photoSource ? 'Change reference photo' : 'Add a reference photo'}
        >
          {photoSource ? <Image source={photoSource} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
          <Text style={styles.photoLabel}>{uploading ? 'Uploading…' : photoSource ? 'Change' : 'Not added. Add one'}</Text>
        </Pressable>

        {/* At the end, so members review everything before saving (Save is
            also at the top of the sheet). */}
        <Button title="Save" onPress={save} loading={busy} disabled={uploading} />
      </SheetScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { padding: space.xl, gap: space.lg, paddingBottom: space.xxl },
  row: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
  hint: { ...type.footnote, color: colors.textMuted },
  photo: {
    width: 140,
    height: 140,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'flex-end',
    padding: space.sm
  },
  photoLabel: {
    color: colors.gold,
    fontWeight: '600',
    backgroundColor: colors.scrim,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    overflow: 'hidden'
  }
});
