import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { ScreenInsets } from '../src/components/ScreenInsets';
import { Story } from '../src/components/story/Story';
import { useAuth } from '../src/context/AuthContext';
import { Alert } from '../src/lib/alert';
import { api, privateImage, request, uploadToPinstripe } from '../src/lib/api';
import { initial } from '../src/lib/format';
import { pickImage } from '../src/lib/pickImage';
import { leaving, needsAge, needsGuidelines, needsPhoto, storySlides, whatsNewStep } from '../src/lib/story';
import { colors } from '../src/theme';

// Once per member, over the first screen after signing in (app/_layout.js):
// the "what's new" story (a welcome, for someone who's just joined), or, for
// someone who's seen that, just a question they haven't answered: 18 or over,
// the community guidelines, or their photo (src/lib/story.js). The first two
// come back over anything else until they're answered.
export default function WhatsNew() {
  const router = useRouter();
  const navigation = useNavigation();
  const { user, refreshMe, updateUser, signOut } = useAuth();
  // As it was when it opened: saving mustn't take slides away.
  const [step] = useState(() => whatsNewStep(user) || 'story');
  const [reference] = useState(() => privateImage(user?.referencePhotoUrl));
  const firstName = user?.preferredName || user?.firstName || null;
  const [slides] = useState(() => storySlides({ step, age: needsAge(user), guidelines: needsGuidelines(user), firstName, newMember: Boolean(user?.newMember), news: user?.emailNews === false, needsPhoto: needsPhoto(user), reference: Boolean(reference) }));
  const [mine, setMine] = useState({ firstName, initial: initial(user?.name), night: null, met: [], photos: [] });
  const [busy, setBusy] = useState(null); // 'reference' | 'upload' | 'under18'

  // Theirs arrives while the first slide is up; without it, it's stand-ins.
  useEffect(() => {
    if (step !== 'story') return undefined;
    let here = true;
    api
      .whatsNew()
      .then((theirs) => {
        if (!here) return;
        setMine((now) => ({ ...now, night: theirs.night || null, met: theirs.met || [], photos: theirs.photos || [] }));
        Image.prefetch([...(theirs.photos || []), ...(theirs.met || []).map((person) => person.avatarUrl)].filter(Boolean)).catch(() => {});
      })
      .catch(() => {});
    return () => {
      here = false;
    };
  }, [step]);

  // It closes straight away, and what they did is saved behind it: nobody is
  // kept here by a bad connection. If it can't be saved, it comes back another
  // day. Only once, and only this screen: a photo can finish saving after they've
  // gone back and opened something else.
  const closed = useRef(false);
  const close = useCallback(
    (answered) => {
      if (closed.current || !navigation.isFocused()) return;
      closed.current = true;
      const done = { ...(step === 'story' ? { whatsNewSeen: true } : null), ...(answered ? { avatarPromptDone: true } : null) };
      if (Object.keys(done).length) {
        api
          .updateMe(done)
          .then(refreshMe)
          .catch(() => {});
      }
      router.back();
    },
    [navigation, refreshMe, router, step]
  );

  // A notification can open over a question, and the question over that
  // (app/_layout.js): once they've answered there, this one has nothing to ask.
  const [asks] = useState(() => ({ age: needsAge(user), guidelines: needsGuidelines(user) }));
  const [said, setSaid] = useState({}); // what they've answered from here
  const answeredThere = (asks.age && !said.age && !needsAge(user)) || (asks.guidelines && !said.guidelines && !needsGuidelines(user));
  useFocusEffect(
    useCallback(() => {
      if (!answeredThere || closed.current) return;
      closed.current = true;
      router.back();
    }, [answeredThere, router])
  );

  // Android's Back button goes through these too (Story.js).
  const leave = useCallback(() => close(false), [close]);

  // Saved behind the story, like the rest.
  const save = (what) => {
    api
      .updateMe(what)
      .then(refreshMe)
      .catch(() => {});
  };

  // Taken as said straight away, or the app would ask again (app/_layout.js)
  // while it's being saved. If it can't be, the next look at their profile says
  // so, and it's asked again then.
  const adult = () => {
    setSaid((now) => ({ ...now, age: true }));
    updateUser({ ...user, ageConfirmed: true });
    save({ ageConfirmed: true });
  };

  // They agree at the end of it, and come back here.
  const readShort = () => {
    setSaid((now) => ({ ...now, guidelines: true }));
    router.push('/info/guidelines-short');
  };

  // The one other way past the guidelines. Apple asks for deleting an account to
  // be in the app, so it's offered here: their profile is behind the question.
  const confirmSignOut = () =>
    Alert.alert(leaving.title, leaving.text, [
      { text: 'Sign out', onPress: signOut },
      { text: 'Delete account', style: 'destructive', onPress: () => router.push('/delete-account') },
      { text: 'Cancel', style: 'cancel' }
    ]);

  // Sure they're under 18: their account is blocked and signed out everywhere,
  // so this waits until that's saved. Then the screen that says so, which they
  // also get if they sign in again (app/sign-in.js).
  const refuse = async () => {
    setBusy('under18');
    try {
      await api.updateMe({ under18: true });
      closed.current = true;
      router.replace('/adults-only');
      await signOut();
    } catch (e) {
      Alert.alert('Couldn’t save that', e.message);
      setBusy(null);
    }
  };

  // Their new photo, which is always the last slide.
  const answer = async (which, work) => {
    setBusy(which);
    try {
      await work();
      if (closed.current) {
        refreshMe().catch(() => {});
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      close(true);
    } catch (e) {
      if (closed.current) return;
      Alert.alert('Couldn’t update your photo', e.message);
      setBusy(null);
    }
  };

  const chooseAnother = async () => {
    const asset = await pickImage({ title: 'Profile photo', message: 'Shown to other members on your profile and in chats.' });
    if (!asset) return;
    answer('upload', async () => {
      const { upload } = await api.avatarUploadTarget();
      const photo = await uploadToPinstripe(upload, { ...asset, fileName: asset.fileName || 'avatar.jpg' });
      await api.setAvatar(photo.id);
    });
  };

  if (answeredThere) return <View style={{ flex: 1, backgroundColor: colors.navyDeep }} />;
  return (
    <ScreenInsets>
      <Story
        slides={slides}
        mine={mine}
        referencePhoto={reference}
        busy={busy}
        onClose={leave}
        onAdult={adult}
        onUnder18={refuse}
        onGuidelines={readShort}
        onSignOut={confirmSignOut}
        agreed={user?.termsAgreed === true}
        onNews={(emailNews) => save({ emailNews })}
        onUseReference={() => answer('reference', () => request('/api/v1/me/avatar/from-reference', { method: 'POST' }))}
        onChoose={chooseAnother}
        onNoPhoto={() => close(true)}
      />
    </ScreenInsets>
  );
}
