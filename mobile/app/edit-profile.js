import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { useAuth } from '../src/context/AuthContext';
import { api, privateImage } from '../src/lib/api';
import { pickImage } from '../src/lib/pickImage';
import { useSheetPadding } from '../src/lib/layout';
import { Button } from '../src/components/Button';
import { Field, SectionTitle, ToggleRow } from '../src/components/Form';
import { SheetCancel } from '../src/components/SheetCancel';
import { colors, radius, space, type } from '../src/theme';

// Everything the website's profile page edits: names, how we reach you, the
// private reference photo, plus the bio and Instagram handle members see.
export default function EditProfile() {
  const router = useRouter();
  const { user, refreshMe } = useAuth();
  const gutter = useSheetPadding(space.xl);
  const [form, setForm] = useState({
    firstName: user?.firstName || '',
    lastName: user?.lastName || '',
    preferredName: user?.preferredName || '',
    shareFirstName: user?.shareFirstName !== false,
    instagram: user?.instagram?.handle || '',
    phoneNumber: user?.phoneNumber || '',
    preferredContactMethod: user?.preferredContactMethod || '',
    bio: user?.bio || ''
  });
  const [photo, setPhoto] = useState(null); // newly uploaded { uri, ref }
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const changePhoto = async () => {
    const asset = await pickImage({
      title: 'Reference photo',
      message: 'A clear photo that shows your face, or something that makes you easy to recognise. Only the team sees it.'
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
      if (handle && handle !== user?.instagram?.handle) changes.instagramHandle = handle;
      if (photo) changes.referencePhoto = photo.ref;
      await api.updateMe(changes);
      await refreshMe();
      Alert.alert('Saved', 'Your profile is up to date.', [{ text: 'OK', onPress: () => router.back() }]);
    } catch (e) {
      Alert.alert('Couldn’t save', e.message);
    } finally {
      setBusy(false);
    }
  };

  const photoSource = photo ? { uri: photo.uri } : privateImage(user?.referencePhotoUrl);

  return (
    // In a form sheet, KeyboardAvoidingView mis-measures and leaves the sheet
    // blank; the scroll view makes room for the keyboard itself.
    <>
      <SheetCancel done={{ label: busy ? 'Saving' : 'Save', onPress: save, disabled: busy || uploading }} />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.content, gutter]}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <SectionTitle>About you</SectionTitle>
        <View style={styles.row}>
          <Field style={styles.flex} label="First name" value={form.firstName} onChangeText={set('firstName')} maxLength={60} />
          <Field style={styles.flex} label="Last name" value={form.lastName} onChangeText={set('lastName')} maxLength={60} />
        </View>
        <ToggleRow
          title="Show my full name to members"
          description="Off: members see only your preferred name."
          value={form.shareFirstName}
          onValueChange={set('shareFirstName')}
        />
        <Field label="Preferred name" hint="What other members call you." value={form.preferredName} onChangeText={set('preferredName')} maxLength={60} />
        <Field label="Bio" hint={`Members see it on your profile. ${form.bio.length} of 300 characters.`} value={form.bio} onChangeText={set('bio')} maxLength={300} multiline placeholder="A line about you" />

        <SectionTitle>Staying in touch</SectionTitle>
        <Field label="Instagram" value={form.instagram} onChangeText={set('instagram')} autoCapitalize="none" autoCorrect={false} placeholder="@yourhandle" />
        <Field label="Phone number" hint="Only the team sees this." value={form.phoneNumber} onChangeText={set('phoneNumber')} keyboardType="phone-pad" autoComplete="tel" />
        <Field label="Other way to reach you" hint="Optional, e.g. if you’re not on Instagram." value={form.preferredContactMethod} onChangeText={set('preferredContactMethod')} />
        <Text style={styles.hint}>Email: {user?.email}. Contact the team to change it.</Text>

        <SectionTitle>Reference photo</SectionTitle>
        <Text style={styles.hint}>
          A clear photo that shows your face, or something that makes you easy to recognise. The team uses it to recognise you if there’s ever a question about a photo or a review. Only the team sees it; your public photo is separate.
        </Text>
        <Pressable onPress={changePhoto} disabled={uploading} style={styles.photo} accessibilityRole="button" accessibilityLabel={photoSource ? 'Change reference photo' : 'Add a reference photo'}>
          {photoSource ? <Image source={photoSource} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
          <Text style={styles.photoLabel}>{uploading ? 'Uploading…' : photoSource ? 'Change' : 'Not added. Add one'}</Text>
        </Pressable>

        {/* At the end, so members review everything before saving (Save is
            also at the top of the sheet). */}
        <Button title="Save" onPress={save} loading={busy} disabled={uploading} />
      </ScrollView>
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
