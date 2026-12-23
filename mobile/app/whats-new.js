import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler } from 'react-native';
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
import { needsPhoto, storySlides, whatsNewStep } from '../src/lib/story';

// Once per member, over the first screen after signing in (app/_layout.js):
// the "what's new" story (a welcome, for someone who's just joined), or just the photo question if they've seen the story
// on the website (src/lib/story.js).
export default function WhatsNew() {
  const router = useRouter();
  const navigation = useNavigation();
  const { user, refreshMe } = useAuth();
  // As it was when it opened: saving mustn't take slides away.
  const [step] = useState(() => whatsNewStep(user) || 'story');
  const [reference] = useState(() => privateImage(user?.referencePhotoUrl));
  const firstName = user?.preferredName || user?.firstName || null;
  const [slides] = useState(() => storySlides({ step, firstName, newMember: Boolean(user?.newMember), news: user?.emailNews === false, needsPhoto: needsPhoto(user), reference: Boolean(reference) }));
  const [mine, setMine] = useState({ firstName, initial: initial(user?.name), night: null, met: [], photos: [] });
  const [busy, setBusy] = useState(null); // 'reference' | 'upload'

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

  // Android's Back button closes it like Skip.
  useFocusEffect(
    useCallback(() => {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        close(false);
        return true;
      });
      return () => back.remove();
    }, [close])
  );

  // Saved behind the story, like the rest. No, or Skip, leaves them off.
  const sayYesToNews = () => {
    api
      .updateMe({ emailNews: true })
      .then(refreshMe)
      .catch(() => {});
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

  return (
    <ScreenInsets>
      <Story
        slides={slides}
        mine={mine}
        referencePhoto={reference}
        busy={busy}
        onClose={() => close(false)}
        onNews={sayYesToNews}
        onUseReference={() => answer('reference', () => request('/api/v1/me/avatar/from-reference', { method: 'POST' }))}
        onChoose={chooseAnother}
        onNoPhoto={() => close(true)}
      />
    </ScreenInsets>
  );
}
