import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { api } from '../../src/lib/api';
import { useAuth } from '../../src/context/AuthContext';
import { useChat } from '../../src/context/ChatContext';
import { memberSince } from '../../src/lib/format';
import { loadEvenings, nightsTogether } from '../../src/lib/evenings';
import { shelfDate } from '../../src/lib/nights';
import { numberWords } from '../../src/lib/tonight';
import { Button } from '../../src/components/Button';
import { Content } from '../../src/components/Content';
import { EmptyState } from '../../src/components/EmptyState';
import { PressableScale } from '../../src/components/Motion';
import { openInstagram } from '../../src/components/ProfileBits';
import { BigPortrait, CoverImage, coverOf } from '../../src/components/night';
import { colors, fonts, space } from '../../src/theme';

// A member's profile: the gent first (portrait, name, bio, Instagram and a
// message button), then the nights you've been to together. The band at the
// top is the cover of the last night you shared.
export default function MemberProfile() {
  const { id } = useLocalSearchParams();
  const { client } = useChat();
  const { user } = useAuth();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const headerHeight = useHeaderHeight();
  const [member, setMember] = useState(null);
  const [together, setTogether] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const { member: m } = await api.member(id);
      setMember(m);
    } catch (e) {
      setError(e.message);
    }
    if (user?.id && user.id !== id) {
      loadEvenings(user.id)
        .then((ev) => setTogether(nightsTogether(ev, id)))
        .catch(() => setTogether([]));
    }
  }, [id, user?.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const toggleBlock = () => {
    const blocking = !member.blockedByMe;
    const go = () =>
      client
        ?.request(blocking ? 'block' : 'unblock', { userId: member.id })
        .then(load)
        .catch((e) => Alert.alert('Something went wrong', e.message));
    if (!blocking) return go();
    Alert.alert(`Block ${member.name}?`, 'You won’t see their messages in group chats, and neither of you can message the other.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block', style: 'destructive', onPress: go }
    ]);
  };

  if (error) {
    return (
      <View style={styles.screen}>
        <EmptyState symbol="person.crop.circle.badge.exclamationmark" title="Member not found" message={error} />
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
  const shared = together || [];
  const lastShared = shared[0] || null;

  return (
    <>
      <Stack.Screen options={{ title: '', headerTransparent: true, scrollEdgeEffects: { top: 'hidden', bottom: 'automatic', left: 'automatic', right: 'automatic' } }} />
      <ScrollView style={styles.screen} contentInsetAdjustmentBehavior="never">
        <View style={[styles.band, { height: headerHeight + (wide ? 200 : 120) }]}>
          <CoverImage cover={coverOf(lastShared)} seed={lastShared?.id || member.id} tone="band" />
        </View>
        <Content style={[styles.content, wide && styles.contentWide]}>
          <BigPortrait member={member} width={wide ? 260 : 148} />
          <View style={styles.text}>
            <Text style={[styles.name, { fontSize: wide ? 72 : 52, lineHeight: wide ? 72 : 54 }]} accessibilityRole="header">
              {member.name}
            </Text>
            {meta ? <Text style={styles.meta}>{`${meta}.`}</Text> : null}
            {member.isAdmin ? <Text style={styles.meta}>Part of the Manchester Gents team.</Text> : null}
            {member.bio ? <Text style={styles.bio}>{member.bio}</Text> : null}
            {member.instagram ? (
              <Text style={styles.meta}>
                On Instagram as{' '}
                <Text style={styles.link} onPress={() => openInstagram(member.instagram)} accessibilityRole="link">
                  @{member.instagram.handle}
                </Text>
              </Text>
            ) : null}
            {member.canMessage ? (
              <Button
                title={`Message ${first}`}
                onPress={() => router.push(`/chat/new?userId=${encodeURIComponent(member.id)}`)}
                style={styles.message}
              />
            ) : null}
          </View>
        </Content>

        {!member.isMe && together ? (
          <Content style={[styles.together, wide && styles.wideSides]}>
            <Text style={styles.heading} accessibilityRole="header">
              Nights together
            </Text>
            <Text style={styles.sub}>
              {shared.length
                ? `You and ${first} have been to ${numberWords(shared.length)} ${shared.length === 1 ? 'night' : 'nights'} together.`
                : `You haven’t been to a night with ${first} yet.`}
            </Text>
            {shared.length ? (
              <View style={styles.nights}>
                {shared.map((n) => (
                  <PressableScale
                    key={n.id}
                    onPress={() => router.push(`/gallery/${n.id}`)}
                    style={styles.night}
                    accessibilityRole="button"
                    accessibilityLabel={`${n.title}, ${shelfDate(n)}. Open its photos`}
                  >
                    <View style={styles.thumb}>
                      <CoverImage cover={coverOf(n)} seed={n.id} tone="none" scale={0.25} />
                    </View>
                    <Text style={styles.nightName} numberOfLines={1}>{n.title}</Text>
                    <Text style={styles.nightDate}>{shelfDate(n)}</Text>
                  </PressableScale>
                ))}
              </View>
            ) : null}
          </Content>
        ) : null}

        {!member.isMe ? (
          <Content style={[styles.blockRow, wide && styles.wideSides]}>
            <Button
              title={member.blockedByMe ? `Unblock ${first}` : `Block ${first}`}
              variant={member.blockedByMe ? 'outline' : 'ghost'}
              onPress={toggleBlock}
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
  band: { overflow: 'hidden' },
  content: { paddingHorizontal: 22, marginTop: -64, gap: space.lg },
  contentWide: { flexDirection: 'row', gap: 40, paddingHorizontal: 40, marginTop: -120 },
  text: { flex: 1, gap: space.sm },
  name: { fontFamily: fonts.heading, color: colors.text },
  meta: { color: colors.textMuted, fontSize: 16, lineHeight: 23 },
  bio: { color: colors.text, fontSize: 18, lineHeight: 28, marginTop: space.sm },
  link: { color: colors.gold, fontWeight: '600' },
  message: { alignSelf: 'flex-start', paddingHorizontal: 28, marginTop: space.md },
  together: { paddingHorizontal: 22, paddingTop: 40, gap: 6 },
  heading: { color: colors.text, fontSize: 22, fontWeight: '600' },
  sub: { color: colors.textMuted, fontSize: 16, lineHeight: 23 },
  nights: { marginTop: space.md },
  night: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(247, 244, 237, 0.12)'
  },
  thumb: { width: 46, height: 46, borderRadius: 5, overflow: 'hidden', backgroundColor: colors.navyDeep },
  nightName: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '600' },
  nightDate: { color: colors.textMuted, fontSize: 14 },
  blockRow: { paddingHorizontal: 22, paddingTop: 36, paddingBottom: 80 },
  block: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  wideSides: { paddingHorizontal: 40 }
});
