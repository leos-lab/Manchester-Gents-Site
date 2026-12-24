import { useCallback, useEffect, useRef, useState } from 'react';
import { REFERENCE_PHOTO_TEXT } from '../../../src/lib/copy';
import { Linking, Pressable, RefreshControl, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Alert } from '../../../src/lib/alert';
import { APP_STATS_OFFERED, loadAppStats, setAppStats } from '../../../src/lib/appStats';
import Animated from 'react-native-reanimated';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import Constants from 'expo-constants';
import { COMPATIBLE_PHOTOS } from '../../../src/lib/filePart';
import { launchPicker } from '../../../src/lib/pickImage';
import { useAuth } from '../../../src/context/AuthContext';
import { useChat } from '../../../src/context/ChatContext';
import { api, uploadToPinstripe } from '../../../src/lib/api';
import { showActions } from '../../../src/lib/actionSheet';
import { longDate, memberSince } from '../../../src/lib/format';
import { Avatar } from '../../../src/components/Avatar';
import { Button } from '../../../src/components/Button';
import { Icon } from '../../../src/components/Icon';
import { NativeSwitch } from '../../../src/components/NativeSwitch';
import { openInstagram } from '../../../src/components/ProfileBits';
import { NotificationToolbar } from '../../../src/components/NotificationBell';
import { ScreenInsets, ScrollEdgeFade, useScrollEdge } from '../../../src/components/ScreenInsets';
import { ThemedText } from '../../../src/components/ThemedText';
import { CoverAside, CoverShelf, Faces, NightActions, NightBand, NightCover, NightSentence, NightSub, sentenceSize } from '../../../src/components/night';
import { nightSentence, nightPhase } from '../../../src/lib/tonight';
import { nightsCount, nightWhere, photosLine, placesLine, rsvpStatus, shelfDate } from '../../../src/lib/nights';
import { loadEvenings } from '../../../src/lib/evenings';
import { useNights } from '../../../src/lib/useNights';
import { confirmGiveBack, galleryHref, useNightActions } from '../../../src/lib/useNightActions';
import { useNightsChanged } from '../../../src/lib/nightEvents';
import { useGutter } from '../../../src/lib/layout';
import { colors, space, MAX_CONTENT_WIDTH } from '../../../src/theme';

const firstNameOf = (user) => user?.preferredName || user?.firstName || user?.name?.split(' ')[0] || null;
const NUMBER_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const inWords = (n) => NUMBER_WORDS[n] || String(n);
const TAB = 'profile';
// The centred column, with its side padding.
const CONTENT_WIDTH = MAX_CONTENT_WIDTH + 2 * space.gutter;
const SUPPORT_EMAIL = 'hello@manchestergents.com';
// "Version 1.0.0", plus the build's variant on the test builds.
const VARIANT = Constants.expoConfig?.extra?.variant;
const VERSION_LINE = `Version ${Constants.expoConfig?.version || '1.0.0'}${VARIANT && VARIANT !== 'production' ? ` (${VARIANT === 'uat' ? 'UAT' : VARIANT})` : ''}`;

// Your evenings (the next night you're going to, the gents you've met, the
// nights you've been to), then how members see you and your settings.
export default function Profile() {
  return (
    <ScreenInsets>
      <ProfileScreen />
    </ScreenInsets>
  );
}

function ProfileScreen() {
  const router = useRouter();
  const win = useWindowDimensions();
  const headerHeight = useHeaderHeight();
  const gutter = useGutter(space.gutter);
  const edge = useScrollEdge();
  const { user, refreshMe, updateUser, signOut } = useAuth();
  const runAction = useNightActions(TAB);
  const { overview, reload } = useNights();
  const [evenings, setEvenings] = useState(null);
  const [nextDetail, setNextDetail] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [emailNews, setEmailNews] = useState(user?.emailNews !== false);
  const [savingEmail, setSavingEmail] = useState(false);
  // The latest saved settings, for putting a switch back after a failed
  // save (a change that arrived meanwhile wins over the value before).
  const emailNewsSaved = useRef(user?.emailNews !== false);
  emailNewsSaved.current = user?.emailNews !== false;
  // Read receipts: the chat server's copy when connected (it follows a
  // change made on another device), else the profile's.
  const { user: chatUser, updateUser: updateChatUser } = useChat();
  const receiptsSetting = typeof chatUser?.readReceipts === 'boolean' ? chatUser.readReceipts : user?.readReceipts !== false;
  const [readReceipts, setReadReceipts] = useState(receiptsSetting);
  const [savingReceipts, setSavingReceipts] = useState(false);
  const receiptsSaved = useRef(receiptsSetting);
  receiptsSaved.current = receiptsSetting;
  // App statistics: this phone's own choice (src/lib/appStats.js), null until read.
  const [shareStats, setShareStats] = useState(null);
  const [savingStats, setSavingStats] = useState(false);

  // Again on each visit, in case it couldn't be read before.
  useFocusEffect(
    useCallback(() => {
      loadAppStats().then(setShareStats);
    }, [])
  );
  useEffect(() => {
    if (typeof user?.emailNews === 'boolean') setEmailNews(user.emailNews);
  }, [user?.emailNews]);
  useEffect(() => {
    setReadReceipts(receiptsSetting);
  }, [receiptsSetting]);

  const loadAll = useCallback(
    (fresh = false) => {
      refreshMe().catch(() => {});
      if (user?.id)
        loadEvenings(user.id, { fresh })
          .then(setEvenings)
          .catch(() => setEvenings({ nights: [], gentsMet: [] }));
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
  const upcoming = overview ? [...(overview.lead && overview.lead.phase !== 'after' ? [overview.lead.event] : []), ...overview.later] : [];
  const booked = upcoming.find((e) => rsvpStatus(e));
  // A test night is never offered as your next night (src/lib/testNights.js);
  // one you've said you're coming to still shows.
  const open = !booked ? upcoming.find((e) => !e.isTest && (!e.signupDeadline || new Date(e.signupDeadline) > now)) : null;

  const loadNext = useCallback(() => {
    if (!booked?.id) return Promise.resolve();
    return api
      .event(booked.id)
      .then(({ event }) => setNextDetail(event))
      .catch(() => {});
  }, [booked?.id]);
  useEffect(() => {
    loadNext();
  }, [loadNext]);
  useNightsChanged(loadNext);

  const pickAvatar = async (source) => {
    const options = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.85, ...COMPATIBLE_PHOTOS };
    // A refused camera explains how to turn it on (src/lib/pickImage.js).
    const asset = await launchPicker(source, options);
    if (!asset) return;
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

  const changeAvatar = () =>
    showActions({
      title: 'Your photo',
      message: 'Members see it on your profile and next to your messages.',
      items: [
        { label: 'Choose from library', icon: 'photo.on.rectangle', onPress: () => pickAvatar('library') },
        { label: 'Take photo', icon: 'camera', onPress: () => pickAvatar('camera') },
        user?.avatarUrl ? { label: 'Remove photo', icon: 'trash', destructive: true, onPress: confirmRemoveAvatar } : null
      ]
    });

  const confirmRemoveAvatar = () =>
    Alert.alert('Remove your photo?', 'Members will see your initial instead until you add another.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          setRemoving(true);
          try {
            await api.removeAvatar();
            await refreshMe().catch(() => {});
          } catch (e) {
            Alert.alert('Couldn’t remove your photo', e.message);
          } finally {
            setRemoving(false);
          }
        }
      }
    ]);

  const confirmSignOut = () =>
    Alert.alert('Sign out?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: signOut }
    ]);

  const changeEmailNews = async (value) => {
    setEmailNews(value);
    setSavingEmail(true);
    try {
      const { me } = await api.updateMe({ emailNews: value });
      await updateUser(me);
    } catch (e) {
      setEmailNews(emailNewsSaved.current);
      Alert.alert('Couldn’t change your emails', e.message);
    } finally {
      setSavingEmail(false);
    }
  };

  // Shown at once; put back if it didn't save.
  const changeReadReceipts = async (value) => {
    setReadReceipts(value);
    setSavingReceipts(true);
    try {
      const { me } = await api.updateMe({ readReceipts: value });
      await updateUser(me);
      updateChatUser({ readReceipts: typeof me?.readReceipts === 'boolean' ? me.readReceipts : value });
    } catch (e) {
      setReadReceipts(receiptsSaved.current);
      Alert.alert('Couldn’t change read receipts', e.message);
    } finally {
      setSavingReceipts(false);
    }
  };

  // Shown at once; put back if it didn't save.
  const changeShareStats = async (value) => {
    const before = shareStats;
    setShareStats(value);
    setSavingStats(true);
    try {
      await setAppStats(value);
      // A visit while it was saving would have read the old choice.
      setShareStats(value);
    } catch {
      setShareStats(before);
      Alert.alert('Couldn’t change app statistics', 'Try again in a moment.');
    } finally {
      setSavingStats(false);
    }
  };

  if (!user) return <View style={styles.screen} />;

  // The cover: the next night you're going to, or the next one with room.
  const night = booked || open || null;
  const detail = booked && nextDetail?.id === booked.id ? { ...booked, ...nextDetail, cover: booked.cover } : night;
  const status = rsvpStatus(detail);
  const guests = (booked && nextDetail?.id === booked.id ? nextDetail.attendees : null) || [];
  const others = guests
    .filter((g) => g.id !== user.id)
    .slice(0, 3)
    .map((g) => g.name.split(' ')[0]);
  let sentence;
  let sub;
  let actions = [];
  if (booked) {
    const words = nightSentence(booked, now, { firstName: nightPhase(booked, now) === 'announced' ? firstNameOf(user) : undefined });
    sentence = words?.sentence || booked.title;
    const alsoGoing = others.length
      ? ` ${others.length === 1 ? others[0] : `${others.slice(0, -1).join(', ')} and ${others[others.length - 1]}`} ${others.length === 1 ? 'is' : 'are'} going too.`
      : '';
    sub = `${nightWhere(booked, now)}.${alsoGoing}`;
    actions = [...(detail?.canChat ? [{ key: 'chat', label: 'Open the night’s chat' }] : []), { key: 'night', label: 'See the night' }];
  } else if (open) {
    // The website dashboard's words for the same state (Low 11).
    sentence = 'No nights on your list yet.';
    sub = `${open.title} is ${nightWhere(open, now)}.${placesLine(open) ? ` ${placesLine(open)}.` : ''}`;
    actions = [{ key: 'night', label: 'Count me in' }];
  } else {
    sentence = 'No nights on your list yet.';
    sub = 'The next night is on its way. We’ll let you know as soon as it’s announced.';
  }

  const giveBack = (going) => ({
    label: going ? 'Can’t make it? Give your place back' : 'Leave the waiting list',
    onPress: () => confirmGiveBack(detail, { going, onDone: () => Promise.all([reload(), loadNext()]) })
  });

  const met = evenings?.gentsMet || [];
  const metCount = evenings?.gentsMetCount ?? met.length;
  const been = evenings?.nights || [];
  const beenCount = evenings?.nightsCount ?? been.length;
  const wide = win.width >= 640;
  // Large accessibility text: the photo goes above the name, so the name and
  // bio get the full width instead of a narrow column beside it (F9).
  const stacked = win.fontScale >= 1.6;

  return (
    <>
      <Stack.Screen
        options={{ title: '', headerLargeTitle: false, scrollEdgeEffects: { top: 'hidden', bottom: 'automatic', left: 'automatic', right: 'automatic' } }}
      />
      <NotificationToolbar />
      <Animated.ScrollView
        style={styles.screen}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={styles.scroll}
        onScroll={edge.onScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            progressViewOffset={headerHeight}
            onRefresh={async () => {
              setRefreshing(true);
              await Promise.all([
                reload(),
                loadNext(),
                refreshMe().catch(() => {}),
                loadEvenings(user.id, { fresh: true })
                  .then(setEvenings)
                  .catch(() => {})
              ]);
              setRefreshing(false);
            }}
            tintColor={colors.gold}
          />
        }
      >
        {/* You first (finding 9): your photo and name at the top, so Profile
            never opens looking like Home; your next night comes after. */}
        <View style={[styles.identity, gutter, { paddingTop: headerHeight + space.lg }]}>
          <View style={[styles.me, stacked && styles.meStacked]}>
            <Pressable
              onPress={changeAvatar}
              disabled={uploading || removing}
              accessibilityRole="button"
              accessibilityLabel="Change your photo"
              style={styles.meAvatar}
            >
              <Avatar name={user.name} uri={user.avatarUrl} size={wide ? 112 : 88} ring />
              <ThemedText variant="footnote" tone="gold" weight="600">
                {uploading ? 'Uploading…' : removing ? 'Removing…' : user.avatarUrl ? 'Change' : 'Add a photo'}
              </ThemedText>
            </Pressable>
            <View style={[styles.meText, stacked && styles.meTextStacked]}>
              <ThemedText variant="title1" accessibilityRole="header">
                {user.name}
              </ThemedText>
              {user.memberSince ? (
                <ThemedText variant="subhead" tone="muted">
                  A member since {memberSince(user.memberSince)}.
                </ThemedText>
              ) : null}
              {user.bio ? (
                <ThemedText variant="callout">{user.bio}</ThemedText>
              ) : (
                <ThemedText variant="subhead" tone="muted">
                  No bio yet.
                </ThemedText>
              )}
              {user.instagram ? (
                <ThemedText variant="subhead" tone="muted">
                  On Instagram as{' '}
                  <ThemedText variant="subhead" tone="gold" weight="600" onPress={() => openInstagram(user.instagram)} accessibilityRole="link">
                    @{user.instagram.handle}
                  </ThemedText>
                </ThemedText>
              ) : null}
            </View>
          </View>
          <View style={styles.buttons}>
            <Button title="Edit your details" variant="outline" size="sm" onPress={() => router.push('/edit-profile')} style={styles.start} />
            <Button
              title="See your profile as others do"
              variant="ghost"
              size="sm"
              onPress={() => router.push(`/profile/member/${user.id}`)}
              style={styles.start}
            />
          </View>
        </View>

        <View style={[styles.nextTitle, gutter]}>
          <ThemedText variant="title2" accessibilityRole="header">
            Your next night
          </ThemedText>
        </View>
        <NightCover
          event={night || { id: user.id }}
          width={win.width}
          column={CONTENT_WIDTH}
          height={Math.round(Math.max(300, Math.min(win.height * 0.38, 420)))}
          aside={
            status === 'CONFIRMED' ? (
              <CoverAside
                title="You’re going"
                text="You’ll also leave the night’s chat if you give your place back."
                link={giveBack(true)}
                align={wide ? 'right' : 'left'}
              />
            ) : status === 'WAITLISTED' ? (
              <CoverAside title="You’re on the waiting list" link={giveBack(false)} align={wide ? 'right' : 'left'} />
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
            onAction={() => router.push(met.length ? '/profile/members?filter=met' : '/members')}
          >
            {met.length ? (
              <Faces
                people={met.map((g) => ({ ...g.member, note: nightsCount(g.nights) }))}
                total={metCount}
                max={wide ? 12 : 8}
                onPress={(p) => router.push(`/profile/member/${p.id}`)}
                onMore={() => router.push('/profile/members?filter=met')}
              />
            ) : null}
          </NightBand>

          {been.length ? (
            <NightBand title="Nights you’ve been to" sub={`${inWords(beenCount)} since you joined. Open one for its photos.`}>
              <CoverShelf
                gutter={gutter}
                width={wide ? 160 : 132}
                items={been.map((e) => ({ event: e, date: shelfDate(e, now), detail: photosLine(e.photoCount) }))}
                hrefFor={(e) => galleryHref(e.id, TAB)}
              />
            </NightBand>
          ) : null}

          <Section title="Private details" sub="Only the organisers see these, to reach you about a night.">
            <Detail
              label="Name"
              value={[user.firstName, user.lastName].filter(Boolean).join(' ') || user.name}
              onChange={() => router.push('/edit-profile?focus=name')}
            />
            <Detail label="Email" value={user.email} />
            <Detail
              label="Phone"
              value={user.phoneNumber || 'Not added'}
              action={user.phoneNumber ? 'Change' : 'Add'}
              onChange={() => router.push('/edit-profile?focus=phone')}
            />
            <Detail
              label="Other way to reach you"
              value={user.preferredContactMethod || 'Not added'}
              action={user.preferredContactMethod ? 'Change' : 'Add'}
              onChange={() => router.push('/edit-profile?focus=contact')}
            />
            <Detail
              label="Reference photo"
              value={REFERENCE_PHOTO_TEXT}
              action={user.referencePhotoUrl ? 'Replace' : 'Add'}
              onChange={() => router.push('/edit-profile?focus=reference')}
            />
          </Section>

          <Section title="Photography notice" sub="We take photos and video at every night. The notice explains how we use them.">
            <ThemedText variant="callout">
              {user.photoNoticeAgreedAt
                ? `You agreed on ${longDate(user.photoNoticeAgreedAt)}. `
                : 'You haven’t agreed to it yet; we’ll ask the next time you say you’re coming. '}
              <ThemedText variant="callout" tone="gold" weight="600" onPress={() => router.push('/info/photography')} accessibilityRole="link">
                {user.photoNoticeAgreedAt ? 'Read it again' : 'Read it'}
              </ThemedText>
            </ThemedText>
          </Section>

          <Section title="Community guidelines" sub="What every member agrees to, so the nights and the chats stay welcoming.">
            {user.termsAgreed === false ? (
              <>
                <ThemedText variant="callout">The guidelines have changed since you last agreed. Please read them before your next night.</ThemedText>
                <Button title="Read and agree" size="sm" onPress={() => router.push('/info/guidelines?accept=1')} style={styles.start} />
              </>
            ) : (
              <ThemedText variant="callout">
                {user.termsSignedAt ? `You agreed to them on ${longDate(user.termsSignedAt)}. ` : 'You’ve agreed to them. '}
                <ThemedText variant="callout" tone="gold" weight="600" onPress={() => router.push('/info/guidelines')} accessibilityRole="link">
                  Read them again
                </ThemedText>
              </ThemedText>
            )}
          </Section>

          <Section title="Your account" sub={`Signed in as ${user.email}.`}>
            <View style={styles.setting}>
              <NativeSwitch label="Emails about nights and club news" value={emailNews} onValueChange={changeEmailNews} disabled={savingEmail} />
              <ThemedText variant="footnote" tone="muted">
                {/* One line whatever the switch says: a shorter line when off
                    moved the section under the finger (L5). Off stops
                    announcements and "haven't replied yet" reminders; reminders
                    for nights you're going to and account emails still come. */}
                New nights, reminders and news. Emails about your account and the nights you’re going to always arrive.
              </ThemedText>
            </View>
            <View style={styles.setting}>
              <NativeSwitch label="Read receipts" value={readReceipts} onValueChange={changeReadReceipts} disabled={savingReceipts} />
              <ThemedText variant="footnote" tone="muted">
                Turn off to stop sharing when you’ve read messages. You won’t see others’ either.
              </ThemedText>
            </View>
            {APP_STATS_OFFERED ? (
              <View style={styles.setting}>
                <NativeSwitch label="Share app statistics" value={shareStats !== false} onValueChange={changeShareStats} disabled={shareStats === null || savingStats} />
                <ThemedText variant="footnote" tone="muted">
                  Your iOS or Android version, the app’s version and which update it’s on, so we know what to support. Off, we don’t keep them.
                </ThemedText>
              </View>
            ) : null}
            <View style={styles.rows}>
              <Row label="Change email address" symbol="envelope" onPress={() => router.push('/change-email')} />
              <Row label="Change password" symbol="key" onPress={() => router.push('/change-password')} />
              {user.isAdmin ? <Row label="Admin" symbol="shield.lefthalf.filled" onPress={() => router.push('/home/admin')} /> : null}
              <Row label="Privacy policy" symbol="hand.raised" onPress={() => router.push('/info/privacy')} />
              <Row label="Sign out" symbol="rectangle.portrait.and.arrow.right" onPress={confirmSignOut} />
            </View>
          </Section>

          <Section
            title="Leaving the club?"
            sub="This removes your profile, your places at nights and your photos. Messages you’ve sent stay in chats without your name. It can’t be undone."
          >
            <View style={styles.rows}>
              <Row label="Delete your account" symbol="trash" danger onPress={() => router.push('/delete-account')} />
            </View>
          </Section>

          {/* The foot: a way to reach the team, and which version this is. */}
          <View style={styles.foot}>
            <ThemedText variant="subhead" tone="muted" style={styles.footText}>
              Need a hand?{' '}
              <ThemedText
                variant="subhead"
                tone="gold"
                weight="600"
                onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => Alert.alert('Contact the team', `Email us at ${SUPPORT_EMAIL}.`))}
                accessibilityRole="link"
              >
                Contact the team
              </ThemedText>
            </ThemedText>
            <ThemedText variant="footnote" tone="muted" style={styles.footText} selectable>
              {VERSION_LINE}
            </ThemedText>
          </View>
        </View>
      </Animated.ScrollView>
      <ScrollEdgeFade edge={edge} height={headerHeight + space.xl} />
    </>
  );
}

function Section({ title, sub, children }) {
  return (
    <View style={styles.section}>
      <ThemedText variant="title2" accessibilityRole="header">
        {title}
      </ThemedText>
      {sub ? (
        <ThemedText variant="subhead" tone="muted" style={styles.sectionSub}>
          {sub}
        </ThemedText>
      ) : null}
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

// A detail read as a line, with a change link beside it.
function Detail({ label, value, onChange, action = 'Change' }) {
  return (
    <View style={styles.detail}>
      <View style={styles.detailText}>
        <ThemedText variant="subhead" tone="muted">
          {label}
        </ThemedText>
        <ThemedText variant="callout" selectable>
          {value}
        </ThemedText>
      </View>
      {onChange ? (
        <Pressable onPress={onChange} hitSlop={10} accessibilityRole="button" accessibilityLabel={`${action} ${label.toLowerCase()}`}>
          <ThemedText variant="subhead" tone="gold" weight="600">
            {action}
          </ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

// A full-width row that does one thing: its own line, so it can't be
// mistaken for the row next to it.
function Row({ label, symbol, danger = false, onPress }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
      <Icon name={symbol} size={18} color={danger ? colors.danger : colors.gold} style={styles.rowIcon} />
      <ThemedText variant="body" tone={danger ? 'danger' : 'default'} style={styles.flex}>
        {label}
      </ThemedText>
      <Icon name="chevron.right" size={14} color={colors.textFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  scroll: { paddingBottom: space.tabBarClearance },
  content: { gap: space.xxxl, paddingTop: space.xl, width: '100%', maxWidth: CONTENT_WIDTH, alignSelf: 'center' },
  flex: { flex: 1 },
  section: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline, paddingTop: 28, gap: space.xs + space.xxs },
  sectionSub: { lineHeight: 22 },
  sectionBody: { marginTop: space.md, gap: space.md },
  identity: { gap: space.lg, paddingBottom: space.xl, width: '100%', maxWidth: CONTENT_WIDTH, alignSelf: 'center' },
  nextTitle: { width: '100%', maxWidth: CONTENT_WIDTH, alignSelf: 'center', paddingBottom: space.sm },
  me: { flexDirection: 'row', gap: space.lg, alignItems: 'flex-start' },
  meStacked: { flexDirection: 'column' },
  meTextStacked: { flex: 0, width: '100%' },
  meAvatar: { alignItems: 'center', gap: space.xs + space.xxs },
  meText: { flex: 1, gap: space.xs + space.xxs },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  start: { alignSelf: 'flex-start' },
  setting: { gap: space.xs + space.xxs, paddingBottom: space.xs },
  detail: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairlineFaint
  },
  detailText: { flex: 1, gap: space.xxs },
  rows: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairlineFaint },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.hairlineFaint
  },
  rowPressed: { opacity: 0.7 },
  rowIcon: { width: 22, height: 22 },
  foot: { alignItems: 'center', gap: space.xs, paddingBottom: space.lg },
  footText: { textAlign: 'center' }
});
