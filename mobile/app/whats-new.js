import { useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useNavigation, useRouter } from 'expo-router';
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
  const [slides] = useState(() => storySlides({ step, firstName, newMember: Boolean(user?.newMember), needsPhoto: needsPhoto(user), reference: Boolean(reference) }));
  const [mine, setMine] = useState({ firstName, initial: initial(user?.name), night: null, met: [], photos: [] });
  const [busy, setBusy] = useState(null); // 'reference' | 'upload' | 'none'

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

  // Seen, however it's closed. If that can't be saved, it comes back another day.
  const saved = useRef(false);
  useEffect(
    () =>
      navigation.addListener('beforeRemove', () => {
        if (step !== 'story' || saved.current) return;
        saved.current = true;
        api
          .updateMe({ whatsNewSeen: true })
          .then(refreshMe)
          .catch(() => {});
      }),
    [navigation, refreshMe, step]
  );

  const close = () => router.back();

  // Their answer about the photo, which is always the last slide.
  const answer = async (which, work) => {
    setBusy(which);
    try {
      if (work) await work();
      await api.updateMe({ avatarPromptDone: true, ...(step === 'story' ? { whatsNewSeen: true } : null) });
      saved.current = true;
      if (work) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await refreshMe().catch(() => {});
      close();
    } catch (e) {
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
        onClose={close}
        onUseReference={() => answer('reference', () => request('/api/v1/me/avatar/from-reference', { method: 'POST' }))}
        onChoose={chooseAnother}
        onNoPhoto={() => answer('none')}
      />
    </ScreenInsets>
  );
}
