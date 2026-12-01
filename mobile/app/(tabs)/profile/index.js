import { useCallback, useEffect, useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { COMPATIBLE_PHOTOS } from '../../../src/lib/filePart';
import * as ImagePicker from 'expo-image-picker';
import { useAuth } from '../../../src/context/AuthContext';
import { api, uploadToPinstripe } from '../../../src/lib/api';
import { longDate, memberSince } from '../../../src/lib/format';
import { Avatar } from '../../../src/components/Avatar';
import { Button } from '../../../src/components/Button';
import { openInstagram } from '../../../src/components/ProfileBits';
import { NotificationToolbar } from '../../../src/components/NotificationBell';
import { CoverAside, CoverShelf, Faces, NightActions, NightBand, NightCover, NightSentence, NightSub, sentenceSize } from '../../../src/components/night';
import { nightSentence, nightPhase } from '../../../src/lib/tonight';
import { nightsCount, nightWhere, photosLine, placesLine, rsvpStatus, shelfDate } from '../../../src/lib/nights';
import { loadEvenings } from '../../../src/lib/evenings';
import { useNights } from '../../../src/lib/useNights';
import { useNightActions } from '../../../src/lib/useNightActions';
import { useGutter } from '../../../src/lib/layout';
import { colors, space, MAX_CONTENT_WIDTH } from '../../../src/theme';

const firstNameOf = (user) => user?.preferredName || user?.firstName || user?.name?.split(' ')[0] || null;
const NUMBER_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const inWords = (n) => NUMBER_WORDS[n] || String(n);

// Your evenings (the next night you're going to, the gents you've met, the
// nights you've been to), then how members see you and your settings.
export default function Profile() {
  const router = useRouter();
  const win = useWindowDimensions();
  const headerHeight = useHeaderHeight();
  const gutter = useGutter(22);
  const { user, refreshMe, signOut } = useAuth();
  const runAction = useNightActions();
  const { overview, reload } = useNights();
  const [evenings, setEvenings] = useState(null);
  const [nextDetail, setNextDetail] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadAll = useCallback(
    (fresh = false) => {
      refreshMe().catch(() => {});
      if (user?.id) loadEvenings(user.id, { fresh }).then(setEvenings).catch(() => setEvenings({ nights: [], gentsMet: [] }));
    },
    [refreshMe, user?.id]
  );

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [loadAll])
  );

  // The next night you're going to (tonight's counts until the morning after).
  const now = new Date();
  const upcoming = overview
    ? [...(overview.lead && overview.lead.phase !== 'after' ? [overview.lead.event] : []), ...overview.later]
    : [];
  const booked = upcoming.find((e) => rsvpStatus(e));
  const open = !booked ? upcoming.find((e) => !e.signupDeadline || new Date(e.signupDeadline) > now) : null;

  useEffect(() => {
    if (!booked?.id) return;
    api.event(booked.id).then(({ event }) => setNextDetail(event)).catch(() => {});
  }, [booked?.id]);

  const pickAvatar = async (source) => {
    const options = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.85, ...COMPATIBLE_PHOTOS };
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
    }
    const result =
      source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    setUploading(true);
    try {
      const { upload } = await api.avatarUploadTarget();
      const photo = await uploadToPinstripe(upload, {
        uri: asset.uri,
        mimeType: asset.mimeType || 'image/jpeg',
        fileName: asset.fileName || 'avatar.jpg'
      });
      await api.setAvatar(photo.id);
      await refreshMe();
    } catch (e) {
      Alert.alert('Couldn’t update your photo', e.message);
    } finally {
      setUploading(false);
    }
  };

  const changeAvatar = () => {
    const actions = [
      { label: 'Choose from library', run: () => pickAvatar('library') },
      { label: 'Take photo', run: () => pickAvatar('camera') }
    ];
    if (user?.avatarUrl) {
      actions.push({
        label: 'Remove photo',
        destructive: true,
        run: () => api.removeAvatar().then(refreshMe).catch((e) => Alert.alert('Couldn’t remove your photo', e.message))
      });
    }
    if (Platform.OS === 'ios') {
      const labels = [...actions.map((a) => a.label), 'Cancel'];
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: labels,
          cancelButtonIndex: labels.length - 1,
          destructiveButtonIndex: actions.findIndex((a) => a.destructive),
          title: 'Your photo',
          message: 'Members see it on your profile and next to your messages.',
          userInterfaceStyle: 'dark'
        },
        (i) => actions[i]?.run()
      );
    } else {
      Alert.alert('Your photo', 'Members see it on your profile and next to your messages.', [
        ...actions.map((a) => ({ text: a.label, style: a.destructive ? 'destructive' : 'default', onPress: a.run })),
        { text: 'Cancel', style: 'cancel' }
      ]);
    }
  };

  const confirmSignOut = () =>
    Alert.alert('Sign out?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: signOut }
    ]);

  if (!user) return <View style={styles.screen} />;

  // The cover: the next night you're going to, or the next one with room.
  const night = booked || open || null;
  const detail = booked && nextDetail?.id === booked.id ? { ...booked, ...nextDetail } : night;
  const status = rsvpStatus(detail);
  const guests = (booked && nextDetail?.id === booked.id ? nextDetail.attendees : null) || [];
  const others = guests.filter((g) => g.id !== user.id).slice(0, 3).map((g) => g.name.split(' ')[0]);
  let sentence;
  let sub;
  let actions = [];
  if (booked) {
    const words = nightSentence(booked, now, { firstName: nightPhase(booked, now) === 'announced' ? firstNameOf(user) : undefined });
    sentence = words?.sentence || booked.title;
    const alsoGoing = others.length ? ` ${others.length === 1 ? others[0] : `${others.slice(0, -1).join(', ')} and ${others[others.length - 1]}`} ${others.length === 1 ? 'is' : 'are'} going too.` : '';
    sub = `${nightWhere(booked, now)}.${alsoGoing}`;
    actions = [
      ...(detail?.canChat ? [{ key: 'chat', label: 'Open the event chat' }] : []),
      { key: 'night', label: 'See the night' }
    ];
  } else if (open) {
    sentence = 'Nothing booked yet.';
    sub = `${open.title} is ${nightWhere(open, now)}.${placesLine(open) ? ` ${placesLine(open)}.` : ''}`;
    actions = [{ key: 'night', label: 'Count me in' }];
  } else {
    sentence = 'Nothing booked yet.';
    sub = 'The next night is on its way. We’ll let you know as soon as it’s announced.';
  }

  const met = evenings?.gentsMet || [];
  const metCount = evenings?.gentsMetCount ?? met.length;
  const been = evenings?.nights || [];
  const beenCount = evenings?.nightsCount ?? been.length;
  const wide = win.width >= 640;

  return (
    <>
      <Stack.Screen options={{ title: '', headerLargeTitle: false, scrollEdgeEffects: { top: 'hidden', bottom: 'automatic', left: 'automatic', right: 'automatic' } }} />
      <NotificationToolbar />
      <ScrollView
        style={styles.screen}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            progressViewOffset={headerHeight}
            onRefresh={async () => {
              setRefreshing(true);
              await Promise.all([reload(), refreshMe().catch(() => {}), loadEvenings(user.id, { fresh: true }).then(setEvenings).catch(() => {})]);
              setRefreshing(false);
            }}
            tintColor={colors.gold}
          />
        }
      >
        <NightCover
          event={night || { id: user.id }}
          width={win.width}
          height={Math.round(Math.max(340, Math.min(win.height * 0.46, 480)))}
          topInset={headerHeight}
          aside={
            status === 'CONFIRMED' ? (
              <CoverAside title="You’re going" text="Can’t make it? Give your place back on the night’s page." align={wide ? 'right' : 'left'} />
            ) : status === 'WAITLISTED' ? (
              <CoverAside title="You’re on the waiting list" align={wide ? 'right' : 'left'} />
            ) : null
          }
        >
          <NightSentence size={Math.min(sentenceSize(win.width, win.height), 50)}>{sentence}</NightSentence>
          <NightSub>{sub}</NightSub>
          <NightActions actions={actions} onAction={(action) => runAction(action, detail)} />
        </NightCover>

        <View style={[styles.content, gutter]}>
          <NightBand
            title="Gents you’ve met"
            sub={
              !evenings
                ? ' '
                : met.length
                  ? 'Everyone who’s been at a night with you. Tap one to see their profile or say hello.'
                  : 'Once you’ve been to a night, the gents you met there will be here.'
            }
            action={met.length ? 'See all' : 'Find a member'}
            onAction={() => router.push(met.length ? '/members?filter=met' : '/members')}
          >
            {met.length ? (
              <Faces
                people={met.map((g) => ({ ...g.member, note: nightsCount(g.nights) }))}
                total={metCount}
                max={wide ? 12 : 8}
                onPress={(p) => router.push(`/member/${p.id}`)}
                onMore={() => router.push('/members?filter=met')}
              />
            ) : null}
          </NightBand>

          {been.length ? (
            <NightBand
              title="Nights you’ve been to"
              sub={`${inWords(beenCount)} since you joined. Open one for its photos.`}
            >
              <CoverShelf
                gutter={gutter}
                width={wide ? 160 : 132}
                items={been.map((e) => ({ event: e, date: shelfDate(e, now), detail: photosLine(e.photoCount) }))}
                onOpen={(e) => router.push(`/gallery/${e.id}`)}
              />
            </NightBand>
          ) : null}

          <Section title="Your photo and bio" sub="Members see these on your profile and next to your messages.">
            <View style={styles.me}>
              <Pressable onPress={changeAvatar} disabled={uploading} accessibilityRole="button" accessibilityLabel="Change your photo" style={styles.meAvatar}>
                <Avatar name={user.name} uri={user.avatarUrl} size={88} ring />
                <Text style={styles.avatarHint}>{uploading ? 'Uploading…' : user.avatarUrl ? 'Change' : 'Add a photo'}</Text>
              </Pressable>
              <View style={styles.meText}>
                <Text style={styles.meName}>{user.name}</Text>
                {user.memberSince ? <Text style={styles.muted}>A member since {memberSince(user.memberSince)}.</Text> : null}
                {user.bio ? <Text style={styles.bio}>{user.bio}</Text> : <Text style={styles.muted}>No bio yet.</Text>}
                {user.instagram ? (
                  <Text style={styles.muted}>
                    On Instagram as{' '}
                    <Text style={styles.link} onPress={() => openInstagram(user.instagram)} accessibilityRole="link">
                      @{user.instagram.handle}
                    </Text>
                  </Text>
                ) : null}
              </View>
            </View>
            <View style={styles.buttons}>
              <Button title="Edit your bio" variant="outline" onPress={() => router.push('/edit-profile')} style={styles.smallButton} />
              <Button title="See your profile" variant="ghost" onPress={() => router.push(`/member/${user.id}`)} style={styles.smallButton} />
            </View>
          </Section>

          <Section title="Private details" sub="Only the organisers see these, to reach you about a night.">
            <Detail label="Name" value={[user.firstName, user.lastName].filter(Boolean).join(' ') || user.name} onChange={() => router.push('/edit-profile')} />
            <Detail label="Email" value={user.email} />
            <Detail label="Phone" value={user.phoneNumber || 'Not added'} onChange={() => router.push('/edit-profile')} />
            <Detail label="Best way to reach you" value={user.preferredContactMethod || 'Not added'} onChange={() => router.push('/edit-profile')} />
            <Detail
              label="Reference photo"
              value="A clear photo that shows your face, or something that makes you easy to recognise. Only the team sees it."
              action="Replace"
              onChange={() => router.push('/edit-profile')}
            />
          </Section>

          <Section title="Photography notice" sub="We take photos and video at every night. The notice explains how we use them.">
            <Text style={styles.line}>
              {user.photoNoticeAgreedAt
                ? `You agreed on ${longDate(user.photoNoticeAgreedAt)}. `
                : 'You haven’t agreed to it yet; we’ll ask when you next book a night. '}
              <Text style={styles.link} onPress={() => router.push('/info/photography')} accessibilityRole="link">
                {user.photoNoticeAgreedAt ? 'Read it again' : 'Read it'}
              </Text>
            </Text>
          </Section>

          <Section title="Community terms" sub="The five things every member agrees to: consent first, a welcoming room, no hate, respect for privacy, and the guidelines.">
            {user.termsAgreed === false ? (
              <>
                <Text style={styles.line}>The terms have changed since you last agreed. Please read them before you book your next night.</Text>
                <Button title="Read and agree" onPress={() => router.push('/info/guidelines?accept=1')} style={styles.smallButton} />
              </>
            ) : (
              <Text style={styles.line}>
                {user.termsSignedAt ? `You agreed to them on ${longDate(user.termsSignedAt)}. ` : 'You’ve agreed to them. '}
                <Text style={styles.link} onPress={() => router.push('/info/guidelines')} accessibilityRole="link">
                  Read them again
                </Text>
              </Text>
            )}
          </Section>

          <Section title="Your account" sub={`Signed in as ${user.email}.`}>
            <View style={styles.buttons}>
              {user.isAdmin ? <Button title="Admin" variant="outline" onPress={() => router.push('/admin')} style={styles.smallButton} /> : null}
              <Button title="Sign out" variant="outline" onPress={confirmSignOut} style={styles.smallButton} />
            </View>
            <Text style={[styles.muted, styles.leaving]}>
              Leaving the club?{' '}
              <Text style={styles.danger} onPress={() => router.push('/delete-account')} accessibilityRole="link">
                Delete your account
              </Text>
              . This removes your profile and your messages, and it can’t be undone.
            </Text>
            <Text style={styles.muted}>
              <Text style={styles.link} onPress={() => router.push('/info/privacy')} accessibilityRole="link">
                Privacy policy
              </Text>
            </Text>
          </Section>
        </View>
      </ScrollView>
    </>
  );
}

function Section({ title, sub, children }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {sub ? <Text style={styles.sectionSub}>{sub}</Text> : null}
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

// A detail read as a line, with a change link beside it.
function Detail({ label, value, onChange, action = 'Change' }) {
  return (
    <View style={styles.detail}>
      <View style={styles.detailText}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue} selectable>
          {value}
        </Text>
      </View>
      {onChange ? (
        <Pressable onPress={onChange} hitSlop={10} accessibilityRole="button" accessibilityLabel={`${action} ${label.toLowerCase()}`}>
          <Text style={styles.detailAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  scroll: { paddingBottom: 140 },
  content: { gap: 40, paddingTop: space.xl, width: '100%', maxWidth: MAX_CONTENT_WIDTH + 44, alignSelf: 'center' },
  section: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(247, 244, 237, 0.14)', paddingTop: 28, gap: 6 },
  sectionTitle: { color: colors.text, fontSize: 22, fontWeight: '600' },
  sectionSub: { color: colors.textMuted, fontSize: 15, lineHeight: 22 },
  sectionBody: { marginTop: space.md, gap: space.md },
  me: { flexDirection: 'row', gap: space.lg, alignItems: 'flex-start' },
  meAvatar: { alignItems: 'center', gap: 6 },
  avatarHint: { color: colors.gold, fontSize: 13, fontWeight: '600' },
  meText: { flex: 1, gap: 6 },
  meName: { color: colors.text, fontSize: 19, fontWeight: '600' },
  bio: { color: colors.text, fontSize: 16, lineHeight: 24 },
  muted: { color: colors.textMuted, fontSize: 15, lineHeight: 22 },
  link: { color: colors.gold, fontWeight: '600' },
  danger: { color: '#f2b8a8', fontWeight: '600' },
  line: { color: colors.text, fontSize: 16, lineHeight: 24 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  smallButton: { minHeight: 42, paddingHorizontal: 20, alignSelf: 'flex-start' },
  leaving: { marginTop: space.sm },
  detail: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(247, 244, 237, 0.08)'
  },
  detailText: { flex: 1, gap: 2 },
  detailLabel: { color: colors.textMuted, fontSize: 14 },
  detailValue: { color: colors.text, fontSize: 16, lineHeight: 22 },
  detailAction: { color: colors.gold, fontSize: 15, fontWeight: '600' }
});
