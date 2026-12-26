import { useCallback, useRef, useState } from 'react';
import { REFERENCE_PHOTO_TEXT } from '../src/lib/copy';
import { AccessibilityInfo, ActivityIndicator, BackHandler, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../src/lib/alert';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { api } from '../src/lib/api';
import { useContent } from '../src/lib/content';
import { pickImage } from '../src/lib/pickImage';
import { useAuth } from '../src/context/AuthContext';
import { fieldAfter, firstProblem, joinFields, joinProblems } from '../src/lib/joinForm';
import { useDiscardGuard } from '../src/lib/useDiscardGuard';
import { Button } from '../src/components/Button';
import { Content } from '../src/components/Content';
import { Field, ToggleRow } from '../src/components/Form';
import { HeaderBack } from '../src/components/HeaderBack';
import { SheetScrollView } from '../src/components/SheetScrollView';
import { ShortGuidelines } from '../src/components/ShortGuidelines';
import { shortGuidelines } from '../src/lib/shortGuidelines';
import { colors, radius, space, type, FORM_MAX_WIDTH } from '../src/theme';

const STEPS = ['About you', 'Staying in touch', 'Reference photo', 'Profile photo', 'Community guidelines', 'Photography notice'];
// Its button says "I agree", which is the only way on from it.
const GUIDELINES = 4;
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
  const [noticeAgreed, setNoticeAgreed] = useState(false);
  const [adult, setAdult] = useState(false);
  const [joined, setJoined] = useState(false);

  // Leaving with something typed asks first (finding 19); joining doesn't.
  const typed = Object.entries(form).some(([k, v]) => typeof v === 'string' && v.trim() && k !== 'shareFirstName') || Boolean(photo);
  const guarded = typed && !joined;
  useDiscardGuard(guarded, {
    title: 'Leave without joining?',
    message: 'What you’ve typed won’t be saved.',
    stay: 'Keep going',
    go: 'Leave',
    busy: busy && !joined && step === STEPS.length - 1 // creating the account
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
    // Autofill can fill several boxes before the next render: add to what's
    // there by then. `next` only clears errors and closes the keyboard.
    setForm((f) => ({ ...f, [key]: value }));
    const next = { ...form, [key]: value };
    // A switch that puts a box away takes the keyboard from it.
    const showing = joinFields(step, next);
    for (const gone of joinFields(step, form)) if (!showing.includes(gone)) box(gone).input.current?.blur();
    const now = joinProblems(step, next);
    setErrors((shown) => {
      const kept = Object.fromEntries(Object.entries(shown).filter(([k]) => k === 'photo' || k === 'avatar' || now[k]));
      return Object.keys(kept).length === Object.keys(shown).length ? shown : kept;
    });
  };

  // Each box by its name: `input` to type in, `box` with its label.
  const page = useRef(null);
  const column = useRef(null);
  const boxes = useRef({});
  const box = (key) => (boxes.current[key] ||= { input: { current: null }, box: { current: null } });

  // Everything a box needs. Return goes to the next one, as in Sign in, and
  // from the last one it continues.
  const field = (key) => ({
    ref: box(key).input,
    boxRef: box(key).box,
    value: form[key],
    onChangeText: set(key),
    error: errors[key],
    returnKeyType: 'next',
    submitBehavior: 'submit',
    onSubmitEditing: () => {
      const after = fieldAfter(step, form, key);
      if (after) box(after).input.current?.focus();
      else next();
    }
  });

  // The first box with an error, brought up under the step band. The band
  // sticks to the top and the column starts right below it, so a place in the
  // column is the place to scroll to.
  const showProblem = (e) => {
    const key = firstProblem(step, form, e);
    if (!key || !column.current) return;
    box(key).box.current?.measureLayout(column.current, (x, y) => page.current?.scrollTo({ y: Math.max(0, y - space.md), animated: true }));
  };

  const goTo = useCallback((at) => {
    // The boxes of the step before stay mounted (Offstage): don't leave the
    // keyboard up for one that's out of sight.
    Keyboard.dismiss();
    setStep(at);
    // The guidelines are longer than a screen, and their button's at the end.
    page.current?.scrollTo({ y: 0, animated: false });
  }, []);

  // Android's Back goes back a step, as the Back button at the foot of the
  // page does. On the first step it leaves, and while the account is being
  // made it's the guard's to answer.
  const creating = busy && step === STEPS.length - 1;
  useFocusEffect(
    useCallback(() => {
      if (process.env.EXPO_OS !== 'android' || step === 0 || creating) return undefined;
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        goTo(step - 1);
        return true;
      });
      return () => back.remove();
    }, [step, creating, goTo])
  );

  const validate = () => {
    const e = joinProblems(step, form);
    if (step === 2 && !photo?.ref) e.photo = 'Please add a reference photo.';
    if (step === 3 && !avatarChoice) e.avatar = 'Choose a profile photo, or tap Not now.';
    if (step === GUIDELINES && !adult) e.adult = 'Please confirm you’re 18 or over. Manchester Gents is for adults only.';
    if (step === 3 && avatarChoice === 'upload' && !avatar?.ref) e.avatar = 'Add your profile photo, or choose another option.';
    setErrors(e);
    showProblem(e);
    if (e.adult) {
      page.current?.scrollTo({ y: 0, animated: true });
      AccessibilityInfo.announceForAccessibility(e.adult);
    }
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

  const short = shortGuidelines(content);
  const notice = content?.photographyNotice || null;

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
        // "I agree" to the guidelines is all five of the promises an account keeps.
        ...Object.fromEntries((content?.guidelines || []).map((promise) => [promise.key, true])),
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
    if (step < STEPS.length - 1) goTo(step + 1);
    else submit();
  };

  return (
    <>
      {/* The iPhone's back button is our own (HeaderBack), which with something
          typed asks before leaving: the native one started hiding the header
          before the question, and "Keep going" left the screen with no header
          (F1). The swipe back is off then for the same reason. Android's own
          arrow asks first, so it stays. */}
      {/* A solid header, so the step band can stick right under it. */}
      <Stack.Screen
        options={{
          title: 'Join',
          headerBackVisible: process.env.EXPO_OS !== 'ios',
          gestureEnabled: !guarded,
          headerTransparent: false,
          headerStyle: { backgroundColor: colors.navy }
        }}
      />
      <HeaderBack />
      {/* The scroll view keeps the field being typed in above the keyboard
          and its Done bar (F4), as Sign in does. */}
      {/* The progress bar and "Step 1 of 6" stick under the header, so the
          step stays in view when the form scrolls to the field being typed in
          (N3); the header just says Join. */}
      <View style={styles.flex}>
        <SheetScrollView
          ref={page}
          style={styles.flex}
          contentInsetAdjustmentBehavior="automatic"
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          stickyHeaderIndices={[0]}
        >
          <View style={styles.stepBand}>
            <Content style={styles.stepInner}>
              <View style={styles.progress}>
                {STEPS.map((s, i) => (
                  <View key={s} style={[styles.progressBar, i <= step && styles.progressDone]} />
                ))}
              </View>
              {/* The step in words, as on the website (finding 11). */}
              <Text style={styles.stepCount} accessibilityLabel={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}>
                Step {step + 1} of {STEPS.length}
              </Text>
            </Content>
          </View>
          <Content ref={column} style={styles.content}>
            <Text style={styles.title} accessibilityRole="header">
              {STEPS[step]}
            </Text>

            {/* The boxes of the first two steps stay mounted, out of sight,
                until Join closes. When any of them left the page with a
                password typed, iOS took it for a sign-in and offered to save
                the password of an account that didn't exist yet (F7): the
                password's own, and the Instagram username's as its switch
                went off. */}
            <Offstage shown={step === 0}>
              <View style={styles.row}>
                <Field
                  {...field('firstName')}
                  style={styles.flex}
                  label="First name"
                  maxLength={MAX.name}
                  autoComplete="given-name"
                  textContentType="givenName"
                />
                <Field
                  {...field('lastName')}
                  style={styles.flex}
                  label="Last name"
                  maxLength={MAX.name}
                  autoComplete="family-name"
                  textContentType="familyName"
                />
              </View>
              <ToggleRow
                title="Show my full name to members"
                description="Off: members see only your preferred name."
                value={form.shareFirstName}
                onValueChange={set('shareFirstName')}
              />
              <Offstage shown={!form.shareFirstName}>
                <Field {...field('preferredName')} label="Preferred name" hint="The name members see." maxLength={MAX.name} />
              </Offstage>
              <Field
                {...field('email')}
                label="Email"
                hint="We’ll email you about your account and the nights you’re going to."
                maxLength={MAX.email}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
              />
              <Field
                {...field('password')}
                label="Password"
                hint="At least 8 characters."
                maxLength={MAX.password}
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
              />
            </Offstage>
            <Offstage shown={step === 1}>
              <ToggleRow
                title="I’m on Instagram"
                description="We use your username to recognise you. Not on Instagram? That’s fine: we’ll reach you by email."
                value={form.hasInstagram}
                onValueChange={set('hasInstagram')}
              />
              <Offstage shown={form.hasInstagram}>
                <Field
                  {...field('instagramHandle')}
                  label="Instagram username"
                  placeholder="@yourhandle"
                  maxLength={MAX.handle}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </Offstage>
              <Offstage shown={!form.hasInstagram}>
                <Field
                  {...field('preferredContactMethod')}
                  label="Other way to reach you (optional), for example WhatsApp"
                  maxLength={MAX.contact}
                />
              </Offstage>
              <Field
                {...field('phoneNumber')}
                label="Phone number"
                hint="Optional."
                maxLength={MAX.phone}
                keyboardType="phone-pad"
                autoComplete="tel"
                textContentType="telephoneNumber"
              />
            </Offstage>
            {step < 2 ? null : step === 2 ? (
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
            ) : step === GUIDELINES ? (
              <>
                <ToggleRow
                  title="18 or over"
                  description="I’m 18 or over. Manchester Gents nights and this app are for adults only."
                  value={adult}
                  onValueChange={(on) => {
                    setAdult(on);
                    setErrors({});
                  }}
                />
                {errors.adult ? <Text style={styles.error}>{errors.adult}</Text> : null}
                {/* The guidelines come from the server: without them there's
                    nothing to agree to, so say so with a way to try again. */}
                {short ? (
                  <ShortGuidelines short={short} asks />
                ) : content || contentError ? (
                  <View style={styles.choices}>
                    <Text style={styles.error}>Couldn’t load the guidelines. {contentError}</Text>
                    <Button title="Try again" variant="secondary" onPress={retryContent} />
                  </View>
                ) : (
                  <ActivityIndicator color={colors.gold} />
                )}
              </>
            ) : (
              <>
                {notice ? (
                  <>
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
                title={step === GUIDELINES ? 'I agree' : step === STEPS.length - 1 ? 'Join Manchester Gents' : 'Continue'}
                onPress={next}
                loading={busy && step === STEPS.length - 1}
                disabled={(step === GUIDELINES && !short) || (step === STEPS.length - 1 && Boolean(notice) && !noticeAgreed) || (busy && (step === 2 || step === 3))}
              />
              {step > 0 ? <Button title="Back" variant="ghost" onPress={() => goTo(step - 1)} /> : null}
            </View>
          </Content>
        </SheetScrollView>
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

// Part of the form that stays mounted when it isn't showing. Never collapsed:
// React Native leaves out a view that only has a gap, and making it as it
// hides would take the boxes off the screen and back.
function Offstage({ shown, children }) {
  return (
    <View
      collapsable={false}
      style={shown ? styles.onstage : styles.offstage}
      pointerEvents={shown ? 'auto' : 'none'}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  onstage: { gap: space.lg },
  offstage: { height: 0, overflow: 'hidden', opacity: 0, position: 'absolute' },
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
