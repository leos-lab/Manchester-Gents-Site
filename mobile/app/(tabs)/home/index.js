import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { Image } from 'expo-image';
import { api } from '../../../src/lib/api';
import { loadPhotos } from '../../../src/lib/gallery';
import { useGutter } from '../../../src/lib/layout';
import { useAuth } from '../../../src/context/AuthContext';
import { useChat } from '../../../src/context/ChatContext';
import { Avatar } from '../../../src/components/Avatar';
import { Button } from '../../../src/components/Button';
import { Icon } from '../../../src/components/Icon';
import { PressableScale } from '../../../src/components/Motion';
import { NotificationToolbar } from '../../../src/components/NotificationBell';
import {
  CoverAside,
  CoverShelf,
  Faces,
  Facts,
  NightActions,
  NightBand,
  NightCover,
  NightSentence,
  NightStrip,
  NightSub,
  sentenceSize
} from '../../../src/components/night';
import { nightSentence } from '../../../src/lib/tonight';
import { coverActions, coverAside, nightWhere, placesLine, rsvpStatus, shelfDate, stripStatus, whoYoullSee } from '../../../src/lib/nights';
import { coverHeight, useNights } from '../../../src/lib/useNights';
import { useNightActions } from '../../../src/lib/useNightActions';
import { colors, radius, space, MAX_CONTENT_WIDTH } from '../../../src/theme';

const firstNameOf = (user) => user?.preferredName || user?.firstName || user?.name?.split(' ')[0] || null;

// Home: the night that matters right now, full-bleed under its cover with the
// sentence of the moment (src/lib/tonight.js), then what goes with that
// moment, what's waiting in the chats, later nights and past nights.
export default function Home() {
  const router = useRouter();
  const win = useWindowDimensions();
  const headerHeight = useHeaderHeight();
  const gutter = useGutter(22);
  const { user } = useAuth();
  const { rooms } = useChat();
  const runAction = useNightActions();
  const { overview, reload } = useNights();
  const [detail, setDetail] = useState(null); // the lead night's detail (guest list, chat)
  const [photoCount, setPhotoCount] = useState(null);
  const [admin, setAdmin] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const lead = overview?.lead || null;
  const event = lead?.event || null;
  const leadId = event?.id;

  // The lead night's guest list and chat access; its photo count the morning after.
  useEffect(() => {
    if (!leadId) return undefined;
    let cancelled = false;
    api.event(leadId).then(({ event: e }) => !cancelled && setDetail(e)).catch(() => {});
    if (lead.phase === 'after') {
      api
        .gallery(leadId)
        .then(({ gallery }) => loadPhotos(gallery, 1))
        .then((r) => !cancelled && setPhotoCount(r.total))
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [leadId, lead?.phase]);

  useFocusEffect(
    useCallback(() => {
      if (user?.isAdmin) api.admin.overview().then(setAdmin).catch(() => {});
    }, [user?.isAdmin])
  );

  const refresh = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  };

  const now = new Date();
  // The detail only counts once it's this night's (it loads after the list).
  const leadDetail = detail && leadId && detail.id === leadId ? detail : null;
  const info = leadDetail ? { ...event, ...leadDetail } : event;
  const status = rsvpStatus(info);
  const canChat = Boolean(leadDetail?.canChat);
  const words = event
    ? nightSentence(event, now, {
        firstName: lead.phase === 'announced' ? firstNameOf(user) : undefined,
        photoCount: photoCount ?? undefined
      })
    : null;
  const guests = leadDetail?.attendees || [];
  const others = guests.filter((g) => g.id !== user?.id);
  const actions = event ? coverActions(info, { now, status, canChat }) : [];
  const aside = event ? coverAside(info, { now, status, photos: photoCount }) : null;

  const later = (overview?.later || []).slice(0, lead?.phase === 'after' ? 4 : 3);
  const nextUp = lead?.phase === 'after' ? later[0] : null;
  const season = nextUp ? later.slice(1) : later;
  const past = (overview?.past || []).slice(0, 8);
  const unread = rooms.filter((r) => r.unread > 0 && !r.muted && !r.closed).slice(0, 3);
  const community = rooms.find((r) => r.kind === 'COMMUNITY');
  const size = sentenceSize(win.width, win.height);
  const wide = win.width >= 640;

  // The sub line: the moment's line, plus your place on announced nights.
  let sub = words?.sub || null;
  if (lead?.phase === 'announced' && status === 'CONFIRMED') {
    const names = others.slice(0, 2).map((g) => g.name.split(' ')[0]);
    const rest = Math.max(0, (info.attendeeCount || guests.length) - 1 - names.length);
    sub = `${sub} You’re going${names.length ? `, and so are ${names.join(', ')}${rest ? ` and ${rest} ${rest === 1 ? 'other' : 'others'}` : ''}` : ''}.`;
  } else if (lead?.phase === 'thisWeek' && canChat) {
    sub = `${sub} Say hello in the chat before you get there.`;
  }

  return (
    <>
      {/* The cover runs up under the bar: no scroll-edge band over it. */}
      <Stack.Screen options={{ title: '', headerLargeTitle: false, scrollEdgeEffects: { top: 'hidden', bottom: 'automatic', left: 'automatic', right: 'automatic' } }} />
      <NotificationToolbar />
      <ScrollView
        style={styles.screen}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} progressViewOffset={headerHeight} />}
      >
        {!overview ? (
          <NightCover event={{ id: 'loading' }} height={coverHeight(win)} width={win.width} topInset={headerHeight}>
            <View style={styles.loadingLine} />
          </NightCover>
        ) : event ? (
          <NightCover
            event={info}
            height={coverHeight(win)}
            width={win.width}
            topInset={headerHeight}
            aside={aside ? <CoverAside {...aside} people={guests.slice(0, 4)} align={wide ? 'right' : 'left'} /> : null}
          >
            <NightSentence gold={lead.phase === 'tonight'} size={size} onPress={() => router.push(`/event/${event.id}`)}>
              {words?.sentence || event.title}
            </NightSentence>
            <NightSub>{sub}</NightSub>
            <NightActions
              actions={actions.length ? actions : [{ key: 'night', label: 'See the night' }]}
              onAction={(action) => runAction(action, info)}
            />
          </NightCover>
        ) : (
          <NightCover event={{ id: 'next' }} height={coverHeight(win)} width={win.width} topInset={headerHeight}>
            <NightSentence size={size}>The next night is on its way.</NightSentence>
            <NightSub>We’ll send you a notification as soon as it’s announced.</NightSub>
          </NightCover>
        )}

        <View style={[styles.content, gutter]}>
          {lead?.phase === 'thisWeek' && others.length ? (
            <NightBand title={whoYoullSee(event, now)} sub="Tap anyone to say hello first.">
              <Faces people={others} max={8} onPress={(p) => router.push(`/member/${p.id}`)} onMore={() => router.push(`/event/${event.id}`)} />
            </NightBand>
          ) : null}

          {lead?.phase === 'tonight' ? (
            <NightBand title="On the night">
              <Facts
                wide={wide}
                items={[
                  canChat
                    ? {
                        key: 'late',
                        title: 'Running late?',
                        text: 'Post in the event chat and we’ll save you a seat.',
                        link: { label: 'Open the chat', onPress: () => runAction({ key: 'chat' }, event) }
                      }
                    : null,
                  {
                    key: 'photos',
                    title: 'Taking photos?',
                    text: 'Add them to the night’s gallery so everyone can find themselves.',
                    link: { label: 'Add your photos', onPress: () => runAction({ key: 'photos' }, event) }
                  },
                  status === 'CONFIRMED'
                    ? {
                        key: 'cancel',
                        title: 'Can’t make it after all?',
                        text: 'Give your place back so someone on the waiting list can still come.',
                        link: { label: 'Give your place back', onPress: () => router.push(`/event/${event.id}`) }
                      }
                    : null
                ]}
              />
            </NightBand>
          ) : null}

          {nextUp ? (
            <NightBand
              title={`Next up: ${nextUp.title}`}
              sub={`${nightWhere(nextUp, now)}.${placesLine(nextUp) ? ` ${placesLine(nextUp)}.` : ''}`}
            >
              <View style={styles.row}>
                {rsvpStatus(nextUp) === 'CONFIRMED' ? (
                  <Button title="You’re going: see the night" variant="outline" onPress={() => router.push(`/event/${nextUp.id}`)} />
                ) : (
                  <Button title="Count me in" onPress={() => router.push(`/event/${nextUp.id}`)} style={styles.inlineButton} />
                )}
              </View>
            </NightBand>
          ) : null}

          {admin ? <AdminTodo admin={admin} onOpen={(path) => router.push(path, { withAnchor: true })} /> : null}

          {unread.length ? (
            <NightBand title="Waiting for you" action="All chats" onAction={() => router.push('/chats')}>
              <View style={styles.list}>
                {unread.map((room) => (
                  <PressableScale
                    key={room.id}
                    onPress={() => router.push(`/chat/${room.id}`)}
                    style={styles.listRow}
                    accessibilityRole="button"
                    accessibilityLabel={`${room.title}, ${room.unread} unread`}
                  >
                    {room.kind === 'DIRECT' ? (
                      <Avatar name={room.other?.name} uri={room.other?.photoUrl} size={40} />
                    ) : room.coverImageUrl || room.photoUrl ? (
                      <Image source={{ uri: room.photoUrl || room.coverImageUrl }} style={styles.roomThumb} contentFit="cover" />
                    ) : (
                      <View style={[styles.roomThumb, styles.roomIcon]}>
                        <Icon name={room.kind === 'COMMUNITY' ? 'person.3.fill' : 'calendar'} size={18} color={colors.gold} />
                      </View>
                    )}
                    <View style={styles.flex}>
                      <Text style={styles.rowTitle} numberOfLines={1}>{room.title}</Text>
                      <Text style={styles.muted} numberOfLines={1}>{room.lastBody || 'New messages'}</Text>
                    </View>
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{room.unread > 99 ? '99+' : room.unread}</Text>
                    </View>
                  </PressableScale>
                ))}
              </View>
            </NightBand>
          ) : null}

          {season.length ? (
            <NightBand title="Later this season" sub="Every night gets its own cover once it’s announced." action="All nights" onAction={() => router.push('/events')}>
              <View style={styles.strips}>
                {season.map((e) => (
                  <NightStrip
                    key={e.id}
                    event={e}
                    when={nightWhere(e, now)}
                    status={stripStatus(e)}
                    onPress={() => router.push(`/event/${e.id}`)}
                  />
                ))}
              </View>
            </NightBand>
          ) : null}

          {past.length ? (
            <NightBand title="Past nights" sub="Every night by its cover. Open one for its photos.">
              <CoverShelf
                gutter={gutter}
                width={wide ? 168 : 138}
                items={past.map((e) => ({ event: e, date: shelfDate(e, now), detail: rsvpStatus(e) === 'CONFIRMED' ? 'You were there' : null }))}
                onOpen={(e) => router.push(`/gallery/${e.id}`)}
              />
            </NightBand>
          ) : null}

          {community ? (
            <PressableScale onPress={() => router.push(`/chat/${community.id}`)} style={styles.community} accessibilityRole="button">
              <View style={styles.communityIcon}>
                <Icon name="person.3.fill" size={20} color={colors.gold} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.rowTitle}>Community chat</Text>
                <Text style={styles.muted} numberOfLines={2}>
                  {community.lastBody || 'Say hello to every member of Manchester Gents.'}
                </Text>
              </View>
              <Icon name="chevron.right" size={14} color={colors.textFaint} />
            </PressableScale>
          ) : null}

          <View style={styles.links}>
            <Text style={styles.link} onPress={() => router.push('/info/guidelines')} accessibilityRole="link">
              Community guidelines
            </Text>
            <Text style={styles.link} onPress={() => router.push('/info/photography')} accessibilityRole="link">
              Photography notice
            </Text>
          </View>
        </View>
      </ScrollView>
    </>
  );
}

function AdminTodo({ admin, onOpen }) {
  const next = admin.upcoming?.[0];
  const items = [
    admin.openReports
      ? { key: 'reports', symbol: 'flag.fill', text: `${admin.openReports} chat ${admin.openReports === 1 ? 'report' : 'reports'} to review`, path: '/admin/reports', urgent: true }
      : null,
    admin.betaRequests
      ? { key: 'beta', symbol: 'person.badge.plus', text: `${admin.betaRequests} beta ${admin.betaRequests === 1 ? 'request' : 'requests'} to approve`, path: '/admin/beta' }
      : null,
    admin.newMembers?.length
      ? { key: 'members', symbol: 'person.badge.plus', text: `${admin.newMembers.length} new ${admin.newMembers.length === 1 ? 'member' : 'members'} in the last two weeks`, path: '/admin/members' }
      : null,
    next
      ? {
          key: 'event',
          symbol: 'calendar',
          text: `${next.title}: ${next.confirmed}${next.capacity ? ` of ${next.capacity}` : ''} going${next.waitlisted ? `, ${next.waitlisted} waiting` : ''}`,
          path: `/admin/event/${next.id}`
        }
      : null
  ].filter(Boolean);
  if (!items.length) return null;
  return (
    <NightBand title="For the team" action="Admin" onAction={() => onOpen('/admin')}>
      <View style={styles.list}>
        {items.map((item) => (
          <PressableScale key={item.key} onPress={() => onOpen(item.path)} style={styles.listRow} accessibilityRole="button">
            <Icon name={item.symbol} size={18} color={item.urgent ? colors.danger : colors.gold} style={styles.rowIcon} />
            <Text style={[styles.rowTitle, styles.flex]}>{item.text}</Text>
            <Icon name="chevron.right" size={14} color={colors.textFaint} />
          </PressableScale>
        ))}
      </View>
    </NightBand>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  scroll: { paddingBottom: 140 },
  content: { gap: 40, paddingTop: space.xl, width: '100%', maxWidth: MAX_CONTENT_WIDTH + 44, alignSelf: 'center' },
  loadingLine: { height: 120, width: '70%', borderRadius: radius.sm, backgroundColor: 'rgba(247, 244, 237, 0.06)' },
  flex: { flex: 1 },
  row: { flexDirection: 'row' },
  inlineButton: { paddingHorizontal: 28 },
  strips: { gap: space.md },
  list: { backgroundColor: colors.navyDeep, borderRadius: 4, overflow: 'hidden', boxShadow: 'inset 0 0 0 1px rgba(247, 244, 237, 0.08)' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 60 },
  roomThumb: { width: 40, height: 40, borderRadius: 5 },
  roomIcon: { backgroundColor: colors.steel, alignItems: 'center', justifyContent: 'center' },
  rowIcon: { width: 22, height: 22 },
  rowTitle: { color: colors.text, fontSize: 16, fontWeight: '600' },
  muted: { color: colors.textMuted, fontSize: 14 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeText: { color: colors.navy, fontSize: 12, fontWeight: '700' },
  community: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  communityIcon: { width: 44, height: 44, borderRadius: 5, backgroundColor: colors.steel, alignItems: 'center', justifyContent: 'center' },
  links: { flexDirection: 'row', justifyContent: 'center', gap: space.xl, flexWrap: 'wrap' },
  link: { color: colors.textMuted, fontSize: 14, textDecorationLine: 'underline' }
});
