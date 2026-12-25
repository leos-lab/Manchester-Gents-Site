import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Alert } from '../../src/lib/alert';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { api } from '../../src/lib/api';
import { useChat } from '../../src/context/ChatContext';
import { memberSince } from '../../src/lib/format';
import { shelfDate } from '../../src/lib/nights';
import { nightName, numberWords } from '../../src/lib/tonight';
import { Button } from '../../src/components/Button';
import { Content } from '../../src/components/Content';
import { EmptyState } from '../../src/components/EmptyState';
import { PressableScale } from '../../src/components/Motion';
import { openInstagram } from '../../src/components/ProfileBits';
import { BigPortrait, CoverImage, coverOf } from '../../src/components/night';
import { reportHref } from '../../src/lib/report';
import { useTabHref } from '../../src/lib/useNightActions';
import { colors, DISPLAY_MAX_SCALE, fonts, radius, space, type } from '../../src/theme';
import { plainError } from '../../src/lib/plainError';

// A member's profile: the gent first (portrait, name, bio, Instagram and a
// message button), then the nights you've been to together and are both
// going to (member.nightsTogether, from the server). The band at the top is
// the cover of the last night you shared.
const nightsWords = (n) => `${numberWords(n)} ${n === 1 ? 'night' : 'nights'}`;

// The sentence above the nights, as on the website's profile.
function togetherLine(name, count, upcoming) {
  const going = upcoming[0] ? `you’re both going to ${nightName(upcoming[0].title)}` : null;
  if (count && going) return `You and ${name} have been to ${nightsWords(count)} together, and ${going}.`;
  if (count) return `You and ${name} have been to ${nightsWords(count)} together.`;
  if (going) return `You haven’t been to a night together yet, but ${going}.`;
  return `You and ${name} haven’t been to a night together yet.`;
}

export default function MemberProfile() {
  const { id, fromDm } = useLocalSearchParams();
  const { client } = useChat();
  const router = useRouter();
  // Chats, nights and photos open inside the tab this profile is in (N10).
  const href = useTabHref();
  const { width } = useWindowDimensions();
  const headerHeight = useHeaderHeight();
  const [member, setMember] = useState(null);
  const [error, setError] = useState(null); // { message, status }
  const [retrying, setRetrying] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { member: m } = await api.member(id);
      setMember(m);
      setError(null);
    } catch (e) {
      setError({ message: e.message, status: e.status });
    }
  }, [id]);

  const retry = async () => {
    setRetrying(true);
    await load();
    setRetrying(false);
  };

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Blocking goes through the chat server, so it needs the chat connection.
  const toggleBlock = () => {
    if (blockBusy) return;
    const blocking = !member.blockedByMe;
    const firstName = member.name.split(' ')[0];
    const go = async () => {
      if (!client) {
        Alert.alert('Chat isn’t connected', 'Blocking works through the chats. Check your connection and try again in a moment.');
        return;
      }
      setBlockBusy(true);
      try {
        await client.request(blocking ? 'block' : 'unblock', { userId: member.id });
        // An open chat with them updates its read receipts (src/screens/ChatRoom.js).
        client.emit('block_changed', { userId: member.id, blocked: blocking });
        await load();
      } catch (e) {
        Alert.alert(
          blocking ? `Couldn’t block ${firstName}` : `Couldn’t unblock ${firstName}`,
          plainError(e)
        );
      } finally {
        setBlockBusy(false);
      }
    };
    if (!blocking) return go();
    Alert.alert(`Block ${member.name}?`, 'You won’t see their messages in group chats, and neither of you can message the other.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: go }
    ]);
  };

  // Only when there's nothing to show: a failed refresh keeps the profile.
  if (error && !member) {
    const missing = error.status === 404;
    return (
      <View style={styles.screen}>
        {missing ? (
          <EmptyState symbol="person.crop.circle.badge.exclamationmark" title="Member not found" message={error.message} />
        ) : (
          <EmptyState symbol="wifi.exclamationmark" title="Couldn’t load this profile" message={error.message}>
            <Button title="Try again" variant="secondary" onPress={retry} loading={retrying} />
          </EmptyState>
        )}
      </View>
    );
  }
  if (!member) return <View style={styles.screen} />;

  const wide = width >= 640;
  const first = member.name.split(' ')[0];
  const nights = member.eventsAttended || 0;
  const meta = [
    member.memberSince ? `A member since ${memberSince(member.memberSince)}` : null,
    nights ? `${numberWords(nights)} ${nights === 1 ? 'night' : 'nights'} so far` : null
  ]
    .filter(Boolean)
    .join(', and ');
  const shared = member.nightsTogether || [];
  const pastShared = shared.filter((n) => n.isPast);
  const bothGoing = shared.filter((n) => !n.isPast);
  const lastShared = pastShared[0] || null;
  const together = togetherLine(first, member.nightsTogetherCount ?? pastShared.length, bothGoing);

  return (
    <>
      <Stack.Screen
        options={{ title: '', headerTransparent: true, scrollEdgeEffects: { top: 'hidden', bottom: 'automatic', left: 'automatic', right: 'automatic' } }}
      />
      <ScrollView style={styles.screen} contentContainerStyle={styles.scroll} contentInsetAdjustmentBehavior="never">
        <View style={[styles.band, { height: headerHeight + (wide ? 200 : 120) }]}>
          <CoverImage cover={coverOf(lastShared)} seed={lastShared?.id || member.id} tone="band" />
          {lastShared ? (
            <Text style={[styles.credit, { top: headerHeight + space.xs }]} numberOfLines={1}>
              Cover: {lastShared.title}, the last night you were both at
            </Text>
          ) : null}
        </View>
        <Content style={[styles.content, wide && styles.contentWide]}>
          <BigPortrait member={member} width={wide ? 260 : 148} />
          <View style={styles.text}>
            <Text
              style={[styles.name, { fontSize: wide ? 72 : 52, lineHeight: wide ? 72 : 54 }]}
              accessibilityRole="header"
              maxFontSizeMultiplier={DISPLAY_MAX_SCALE}
            >
              {member.name}
            </Text>
            {meta ? <Text style={styles.meta}>{`${meta}.`}</Text> : null}
            {member.isAdmin ? <Text style={styles.meta}>Part of the Manchester Gents team.</Text> : null}
            {member.bio ? <Text style={styles.bio}>{member.bio}</Text> : null}
            {member.instagram ? (
              <Text style={styles.meta}>
                On Instagram as{' '}
                <Text style={styles.link} onPress={() => openInstagram(member.instagram)} accessibilityRole="link" selectable>
                  @{member.instagram.handle}
                </Text>
              </Text>
            ) : null}
            {member.canMessage ? (
              <Button
                title={`Message ${first}`}
                // Opened from your chat with him: back to that chat rather
                // than a second copy of it on top (M10).
                onPress={() => (fromDm === '1' && router.canGoBack() ? router.back() : router.push(href(`/chat/new?userId=${encodeURIComponent(member.id)}`)))}
                style={styles.message}
              />
            ) : member.onApp === false && !member.blockedByMe ? (
              <Text style={styles.meta}>{first} isn’t on the new app or website yet, so you can’t message them.</Text>
            ) : null}
          </View>
        </Content>

        {!member.isMe ? (
          <Content style={[styles.together, wide && styles.wideSides]}>
            <Text style={styles.heading} accessibilityRole="header">
              Nights together
            </Text>
            <Text style={styles.sub}>{together}</Text>
            {shared.length ? (
              <View style={styles.nights}>
                {shared.map((n) => (
                  <PressableScale
                    key={n.id}
                    onPress={() => router.push(href(n.isPast ? `/gallery/${n.id}` : `/event/${n.id}`))}
                    style={styles.night}
                    accessibilityRole="button"
                    accessibilityLabel={`${n.title}, ${shelfDate(n)}. ${n.isPast ? 'Open its photos' : 'You’re both going'}`}
                  >
                    <View style={styles.thumb}>
                      <CoverImage cover={coverOf(n)} seed={n.id} tone="none" scale={0.25} />
                    </View>
                    <Text style={styles.nightName} numberOfLines={1}>
                      {n.title}
                    </Text>
                    <View style={styles.nightWhen}>
                      <Text style={styles.nightDate}>{shelfDate(n)}</Text>
                      {!n.isPast ? <Text style={[styles.nightDate, styles.bothGoing]}>Both going</Text> : null}
                    </View>
                  </PressableScale>
                ))}
              </View>
            ) : null}
          </Content>
        ) : null}

        {/* Report and Block are neutral, as in the menus: not gold like the
            page's other actions, and not red, which didn't read on the menus'
            glass (L19). */}
        {!member.isMe ? (
          <Content style={[styles.blockRow, wide && styles.wideSides]}>
            <Button
              title={`Report ${first}`}
              variant="secondary"
              size="sm"
              onPress={() => router.push(reportHref({ kind: 'member', targetId: member.id, name: first, picture: member.avatarUrl }))}
              style={styles.block}
            />
            <Button
              title={member.blockedByMe ? `Unblock ${first}` : `Block ${first}`}
              variant={member.blockedByMe ? 'outline' : 'secondary'}
              size="sm"
              onPress={toggleBlock}
              loading={blockBusy}
              disabled={blockBusy}
              style={styles.block}
            />
          </Content>
        ) : null}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  // Room at the foot for the tab bar, which stays on this screen in a tab.
  scroll: { paddingBottom: space.xxxl },
  band: { overflow: 'hidden' },
  credit: { position: 'absolute', right: space.gutter, maxWidth: '70%', ...type.caption, color: colors.textMuted, textAlign: 'right' },
  content: { paddingHorizontal: space.gutter, marginTop: -64, gap: space.lg },
  contentWide: { flexDirection: 'row', gap: space.xxxl, paddingHorizontal: space.gutterWide, marginTop: -120 },
  text: { flex: 1, gap: space.sm },
  name: { fontFamily: fonts.heading, color: colors.text },
  meta: { ...type.callout, color: colors.textMuted },
  bio: { ...type.lede, color: colors.text, marginTop: space.sm },
  link: { color: colors.gold, fontWeight: '600' },
  message: { alignSelf: 'flex-start', paddingHorizontal: 28, marginTop: space.md },
  together: { paddingHorizontal: space.gutter, paddingTop: space.xxxl, gap: 6 },
  heading: { ...type.title2, color: colors.text },
  sub: { ...type.callout, color: colors.textMuted },
  nights: { marginTop: space.md },
  night: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline
  },
  thumb: { width: 46, height: 46, borderRadius: radius.xs, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.navyDeep },
  nightName: { flex: 1, ...type.callout, color: colors.text, fontWeight: '600' },
  nightWhen: { alignItems: 'flex-end' },
  nightDate: { ...type.subhead, color: colors.textMuted },
  bothGoing: { color: colors.gold },
  blockRow: { paddingHorizontal: space.gutter, paddingTop: 36, paddingBottom: 80, flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  block: { alignSelf: 'flex-start' },
  wideSides: { paddingHorizontal: space.gutterWide }
});
