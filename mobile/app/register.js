import { useState } from 'react';
import { REFERENCE_PHOTO_TEXT } from '../src/lib/copy';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../src/lib/alert';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { Stack, usePreventRemove, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { api } from '../src/lib/api';
import { useContent } from '../src/lib/content';
import { pickImage } from '../src/lib/pickImage';
import { useAuth } from '../src/context/AuthContext';
import { Button } from '../src/components/Button';
import { Content } from '../src/components/Content';
import { Field, SectionTitle, ToggleRow } from '../src/components/Form';
import { colors, radius, space, type, FORM_MAX_WIDTH } from '../src/theme';

const STEPS = ['About you', 'Staying in touch', 'Reference photo', 'Profile photo', 'Guidelines'];
const HANDLE = /^[a-z0-9_.]{2,30}$/i;
// The same email check as the server's (zod's, lib/validators.js).
const EMAIL = /^(?!\.)(?!.*\.\.)[a-z0-9_'+\-.]*[a-z0-9_+-]@([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/i;
// Field lengths, in step with the server (lib/validators.js; the other way to
// reach you is capped at the profile's 120 so it can still be edited later).
const MAX = { name: 60, email: 254, password: 200, handle: 31, contact: 120, phone: 30 };

// Joining in the app: the same details, private reference photo and
// agreements as the website's sign-up form (POST /api/register).
export default function Register() {
  const router = useRouter();
  const { signIn } = useAuth();
  const { content, error: contentError, retry: retryContent } = useContent();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    preferredName: '',
    shareFirstName: true,
    email: '',
    password: '',
    hasInstagram: true,
    instagramHandle: '',
    preferredContactMethod: '',
    phoneNumber: ''
  });
  const [photo, setPhoto] = useState(null); // { uri, ref }
  // Public profile photo: 'reference', 'upload' (avatar) or 'none'.
  const [avatarChoice, setAvatarChoice] = useState(null);
  const [avatar, setAvatar] = useState(null); // { uri, ref }
  const [agreed, setAgreed] = useState({});
  const [noticeAgreed, setNoticeAgreed] = useState(false);
  const [adult, setAdult] = useState(false);
  const [joined, setJoined] = useState(false);

  // Leaving with something typed asks first (finding 19); joining doesn't.
  const typed = Object.entries(form).some(([k, v]) => typeof v === 'string' && v.trim() && k !== 'shareFirstName') || Boolean(photo);
  const guarded = typed && !joined;
  usePreventRemove(guarded, ({ repeat }) => {
    Alert.alert('Leave without joining?', 'What you’ve typed won’t be saved.', [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: repeat }
    ]);
  });

  const goBack = () => router.back();
  const edgeSwipe = usePanGesture({
    maxPointers: 1,
    activeOffsetX: 24,
    failOffsetX: -10,
    failOffsetY: [-24, 24],
    onActivate: () => {
      'worklet';
      scheduleOnRN(goBack);
    }
  });

  // Each red error goes as soon as its field is right (not only on Continue).
  const set = (key) => (value) => {
    const next = { ...form, [key]: value };
    setForm(next);
    const now = problems(step, next);
    setErrors((shown) => {
      const kept = Object.fromEntries(Object.entries(shown).filter(([k]) => k === 'photo' || k === 'avatar' || now[k]));
      return Object.keys(kept).length === Object.keys(shown).length ? shown : kept;
    });
  };

  // The step's field errors for these values ({ field: message }).
  const problems = (at, values) => {
    const e = {};
    const form = values;
    if (at === 0) {
      if (!form.firstName.trim()) e.firstName = 'Please provide your first name.';
      if (!form.lastName.trim()) e.lastName = 'Please provide your last name.';
      if (!form.shareFirstName && !form.preferredName.trim()) e.preferredName = 'Add the name you’d like members to see.';
      if (!EMAIL.test(form.email.trim())) e.email = 'Enter a valid email address.';
      if (form.password.length < 8) e.password = 'Use at least 8 characters.';
    }
    if (at === 1) {
      if (form.hasInstagram && !HANDLE.test(form.instagramHandle.trim().replace(/^@/, ''))) {
        e.instagramHandle = 'Enter your Instagram username.';
      }
      const contact = form.preferredContactMethod.trim();
      if (!form.hasInstagram && contact && contact.length < 3) e.preferredContactMethod = 'Use at least 3 characters, or leave it empty.';
      if (form.phoneNumber.trim() && form.phoneNumber.replace(/\D/g, '').length < 7) e.phoneNumber = 'At least 7 digits.';
    }
    return e;
  };

  const validate = () => {
    const e = problems(step, form);
    if (step === 2 && !photo?.ref) e.photo = 'Please add a reference photo.';
    if (step === 3 && !avatarChoice) e.avatar = 'Choose a profile photo, or tap Not now.';
    if (step === 3 && avatarChoice === 'upload' && !avatar?.ref) e.avatar = 'Add your profile photo, or choose another option.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const choosePhoto = async () => {
    const asset = await pickImage({
      title: 'Reference photo',
      message: REFERENCE_PHOTO_TEXT
    });
    if (!asset) return;
    setBusy(true);
    try {
      const { url } = await api.uploadReferencePhoto(asset);
      setPhoto({ uri: asset.uri, ref: url });
      setErrors({});
    } catch (e) {
      Alert.alert('Upload failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  // Uploaded now, parked until the account exists; the server copies it to
  // the new member's public avatar.
  const chooseAvatar = async () => {
    const asset = await pickImage({ title: 'Profile photo', message: 'Shown to other members on your profile and in chats.' });
    if (!asset) return;
    setBusy(true);
    try {
      const { url } = await api.uploadReferencePhoto(asset);
      setAvatar({ uri: asset.uri, ref: url });
      setAvatarChoice('upload');
      setErrors({});
    } catch (e) {
      Alert.alert('Upload failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  const guidelines = content?.guidelines || [];
  const notice = content?.photographyNotice || null;
  const allAgreed = guidelines.length > 0 && guidelines.every((g) => agreed[g.key]) && (noticeAgreed || !notice) && adult;

  const submit = async () => {
    setBusy(true);
    try {
      const handle = form.instagramHandle.trim().replace(/^@/, '').toLowerCase();
      await api.register({
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        preferredName: form.preferredName.trim() || null,
        shareFirstName: form.shareFirstName,
        email: form.email.trim().toLowerCase(),
        password: form.password,
        hasInstagram: form.hasInstagram,
        instagramHandle: form.hasInstagram ? handle : null,
        preferredContactMethod: form.hasInstagram ? null : form.preferredContactMethod.trim() || null,
        phoneNumber: form.phoneNumber.trim() || null,
        profilePhotoUrl: photo.ref,
        profilePhotoOriginalUrl: photo.ref,
        avatarChoice,
        avatarPhotoUrl: avatarChoice === 'upload' ? avatar.ref : null,
        ...Object.fromEntries(guidelines.map((g) => [g.key, true])),
        photoNoticeAgreed: true,
        ageConfirmed: true
      });
      // The account exists: signing in moves on from this screen without asking.
      setJoined(true);
    } catch (e) {
      Alert.alert('Couldn’t create your account', e.message);
      setBusy(false);
      return;
    }
    try {
      await signIn(form.email.trim().toLowerCase(), form.password);
    } catch (e) {
      Alert.alert('Your account is ready', e.message, [{ text: 'OK', onPress: () => router.replace('/sign-in') }]);
      setBusy(false);
    }
  };

  const next = () => {
    if (!validate()) return;
    if (step < STEPS.length - 1) setStep(step + 1);
    else submit();
  };

  return (
    <>
      {/* With something typed, the back button is our own, which asks before
          leaving: the native one started hiding the header before the
          question, and "Keep going" left the screen with no header (F1). The
          swipe back is off for the same reason. */}
      {/* A solid header, so the step band can stick right under it. */}
      <Stack.Screen
        options={{
          title: 'Join',
          headerBackVisible: !guarded,
          gestureEnabled: !guarded,
          headerTransparent: false,
          headerStyle: { backgroundColor: colors.navy }
        }}
      />
      {guarded && process.env.EXPO_OS === 'ios' ? (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button icon="chevron.left" onPress={() => router.back()} variant="prominent" tintColor={colors.headerTint} accessibilityLabel="Back" />
        </Stack.Toolbar>
      ) : null}
      {guarded && process.env.EXPO_OS !== 'ios' ? (
        <Stack.Screen
          options={{
            headerLeft: () => (
              <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
                <Text style={styles.headerBack}>Back</Text>
              </Pressable>
            )
          }}
        />
      ) : null}
      {/* The scroll view keeps the field being typed in above the keyboard
          and its Done bar (F4), as Sign in does. */}
      {/* The progress bar and "Step 1 of 5" stick under the header, so the
          step stays in view when the form scrolls to the field being typed in
          (N3); the header just says Join. */}
      <View style={styles.flex}>
        <ScrollView
          style={styles.flex}
          contentInsetAdjustmentBehavior="automatic"
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          stickyHeaderIndices={[0]}
        >
          <View style={styles.stepBand}>
            <Content style={styles.stepInner}>
              <View style={styles.progress} accessibilityLabel={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}>
                {STEPS.map((s, i) => (
                  <View key={s} style={[styles.progressBar, i <= step && styles.progressDone]} />
                ))}
              </View>
              {/* The step in words, as on the website (finding 11). */}
              <Text style={styles.stepCount} accessibilityElementsHidden importantForAccessibility="no">
                Step {step + 1} of {STEPS.length}
              </Text>
            </Content>
          </View>
          <Content style={styles.content}>
            <Text style={styles.title} accessibilityRole="header">
              {STEPS[step]}
            </Text>

            {step === 0 ? (
              <>
                <View style={styles.row}>
                  <Field
                    style={styles.flex}
                    label="First name"
                    value={form.firstName}
                    onChangeText={set('firstName')}
                    maxLength={MAX.name}
                    autoComplete="given-name"
                    textContentType="givenName"
                    error={errors.firstName}
                  />
                  <Field
                    style={styles.flex}
                    label="Last name"
                    value={form.lastName}
                    onChangeText={set('lastName')}
                    maxLength={MAX.name}
                    autoComplete="family-name"
                    textContentType="familyName"
                    error={errors.lastName}
                  />
                </View>
                <ToggleRow
                  title="Show my full name to members"
                  description="Off: members see only your preferred name."
                  value={form.shareFirstName}
                  onValueChange={set('shareFirstName')}
                />
                {form.shareFirstName ? null : (
                  <Field
                    label="Preferred name"
                    hint="The name members see."
                    value={form.preferredName}
                    onChangeText={set('preferredName')}
                    maxLength={MAX.name}
                    error={errors.preferredName}
                  />
                )}
                <Field
                  label="Email"
                  hint="We’ll email you about new nights and club news. Turn that off any time in your profile; emails about your account and the nights you’re going to always arrive."
                  value={form.email}
                  onChangeText={set('email')}
                  maxLength={MAX.email}
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  error={errors.email}
                />
              </>
            ) : null}
            {/* The password field stays mounted, out of sight, until the last
              step: when it left the screen after step 1, iOS offered to save
              a password for an account that didn't exist yet (F7). */}
            <View
              style={step === 0 ? null : styles.offstage}
              pointerEvents={step === 0 ? 'auto' : 'none'}
              accessibilityElementsHidden={step !== 0}
              importantForAccessibility={step === 0 ? 'auto' : 'no-hide-descendants'}
            >
              <Field
                label="Password"
                hint="At least 8 characters."
                value={form.password}
                onChangeText={set('password')}
                maxLength={MAX.password}
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
                error={errors.password}
              />
            </View>
            {step === 0 ? null : step === 1 ? (
              <>
                <ToggleRow
                  title="I’m on Instagram"
                  description="We use your username to recognise you. Not on Instagram? That’s fine: we’ll reach you by email."
                  value={form.hasInstagram}
                  onValueChange={set('hasInstagram')}
                />
                {form.hasInstagram ? (
                  <Field
                    label="Instagram username"
                    placeholder="@yourhandle"
                    value={form.instagramHandle}
                    onChangeText={set('instagramHandle')}
                    maxLength={MAX.handle}
                    autoCapitalize="none"
                    autoCorrect={false}
                    error={errors.instagramHandle}
                  />
                ) : (
                  <Field
                    label="Other way to reach you (optional), for example WhatsApp"
                    value={form.preferredContactMethod}
                    onChangeText={set('preferredContactMethod')}
                    maxLength={MAX.contact}
                    error={errors.preferredContactMethod}
                  />
                )}
                <Field
                  label="Phone number"
                  hint="Optional."
                  value={form.phoneNumber}
                  onChangeText={set('phoneNumber')}
                  maxLength={MAX.phone}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                  error={errors.phoneNumber}
                />
              </>
            ) : step === 2 ? (
              <>
                <Text style={styles.text}>{REFERENCE_PHOTO_TEXT} Next, you choose a public photo.</Text>
                <Pressable
                  onPress={choosePhoto}
                  disabled={busy}
                  style={styles.photo}
                  accessibilityRole="button"
                  accessibilityLabel={photo ? 'Change reference photo' : 'Add reference photo'}
                >
                  {photo ? <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                  <Text style={[styles.photoLabel, photo && styles.photoLabelOnImage]}>{busy ? 'Uploading…' : photo ? 'Change photo' : 'Add photo'}</Text>
                </Pressable>
                {errors.photo ? <Text style={styles.error}>{errors.photo}</Text> : null}
              </>
            ) : step === 3 ? (
              <>
                <Text style={styles.text}>
                  Members see it on your profile and next to your messages. Your reference photo stays private unless you choose to use it here. You can change
                  it any time.
                </Text>
                {avatarChoice === 'reference' && photo ? (
                  <Image source={{ uri: photo.uri }} style={styles.avatar} contentFit="cover" />
                ) : avatarChoice === 'upload' && avatar ? (
                  <Image source={{ uri: avatar.uri }} style={styles.avatar} contentFit="cover" />
                ) : null}
                <View style={styles.choices}>
                  <Button
                    title="Use my reference photo"
                    variant={avatarChoice === 'reference' ? 'primary' : 'secondary'}
                    onPress={() => {
                      setAvatarChoice('reference');
                      setErrors({});
                    }}
                    disabled={busy}
                  />
                  <Button
                    title={avatarChoice === 'upload' && avatar ? 'Choose another photo' : 'Upload a different photo'}
                    variant={avatarChoice === 'upload' ? 'primary' : 'secondary'}
                    onPress={chooseAvatar}
                    loading={busy}
                    disabled={busy}
                  />
                  <Button
                    title="Not now"
                    variant={avatarChoice === 'none' ? 'primary' : 'ghost'}
                    onPress={() => {
                      setAvatarChoice('none');
                      setErrors({});
                    }}
                    disabled={busy}
                  />
                </View>
                {errors.avatar ? <Text style={styles.error}>{errors.avatar}</Text> : null}
              </>
            ) : (
              <>
                <Text style={styles.text}>Please read and agree to each of these. They’re what keeps the nights and the chats safe and welcoming.</Text>
                {/* The guidelines come from the server: without them there's
                    nothing to agree to, so say so with a way to try again. */}
                {!content ? (
                  contentError ? (
                    <View style={styles.choices}>
                      <Text style={styles.error}>Couldn’t load the guidelines. {contentError}</Text>
                      <Button title="Try again" variant="secondary" onPress={retryContent} />
                    </View>
                  ) : (
                    <ActivityIndicator color={colors.gold} />
                  )
                ) : null}
                <ToggleRow
                  title="18 or over"
                  description="I’m 18 or over. Manchester Gents nights and this app are for adults only."
                  value={adult}
                  onValueChange={setAdult}
                />
                {guidelines.map((g) => (
                  <ToggleRow
                    key={g.key}
                    title={g.title}
                    description={g.description}
                    value={Boolean(agreed[g.key])}
                    onValueChange={(v) => setAgreed((a) => ({ ...a, [g.key]: v }))}
                  />
                ))}
                {notice ? (
                  <>
                    <SectionTitle>{notice.title || 'Photography notice'}</SectionTitle>
                    {(notice.paragraphs || []).map((p) => (
                      <Text key={p} style={styles.small}>
                        {p}
                      </Text>
                    ))}
                    <ToggleRow title="I understand" value={noticeAgreed} onValueChange={setNoticeAgreed} />
                  </>
                ) : null}
                <Text style={styles.small}>
                  By joining you agree to our{' '}
                  <Text style={styles.link} onPress={() => router.push('/info/privacy')} accessibilityRole="link">
                    privacy policy
                  </Text>
                  .
                </Text>
              </>
            )}

            <View style={styles.actions}>
              <Button
                title={step === STEPS.length - 1 ? 'Join Manchester Gents' : 'Continue'}
                onPress={next}
                loading={busy && step === STEPS.length - 1}
                disabled={(step === STEPS.length - 1 && !allAgreed) || (busy && (step === 2 || step === 3))}
              />
              {step > 0 ? <Button title="Back" variant="ghost" onPress={() => setStep(step - 1)} /> : null}
            </View>
          </Content>
        </ScrollView>
        {/* With something typed the system swipe back is off (it hid the header
          before asking, F1). A swipe from the left edge still asks, so it
          isn't silently ignored (N5). */}
        {guarded ? (
          <GestureDetector gesture={edgeSwipe}>
            <View style={styles.edge} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          </GestureDetector>
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  offstage: { height: 0, overflow: 'hidden', opacity: 0, position: 'absolute' },
  headerBack: { ...type.body, color: colors.gold },
  flex: { flex: 1, backgroundColor: colors.navy },
  // One centred column as wide as Sign in's fields (L2).
  content: { padding: space.xl, paddingTop: space.md, gap: space.lg, paddingBottom: space.xxl, maxWidth: FORM_MAX_WIDTH + 2 * space.xl },
  stepBand: { backgroundColor: colors.navy },
  stepInner: { paddingHorizontal: space.xl, paddingVertical: space.sm, gap: space.xs + space.xxs, maxWidth: FORM_MAX_WIDTH + 2 * space.xl },
  edge: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 16 },
  progress: { flexDirection: 'row', gap: space.xs },
  progressBar: { flex: 1, height: 4, borderRadius: radius.xxs, backgroundColor: colors.card },
  progressDone: { backgroundColor: colors.gold },
  stepCount: { ...type.subhead, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  title: { ...type.title1, color: colors.text },
  row: { flexDirection: 'row', gap: space.md },
  text: { ...type.callout, color: colors.text },
  small: { ...type.subhead, lineHeight: 20, color: colors.textMuted },
  link: { color: colors.gold, fontWeight: '600' },
  error: { ...type.subhead, color: colors.danger },
  photo: {
    width: 200,
    height: 200,
    alignSelf: 'center',
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'flex-end',
    padding: space.md
  },
  photoLabel: { ...type.subhead, color: colors.gold, fontWeight: '600', marginBottom: 72 },
  photoLabelOnImage: {
    marginBottom: 0,
    backgroundColor: colors.scrim,
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    overflow: 'hidden'
  },
  avatar: { width: 120, height: 120, borderRadius: radius.pill, alignSelf: 'center', borderWidth: 2, borderColor: colors.gold },
  choices: { gap: space.md },
  actions: { gap: space.sm, marginTop: space.md }
});
