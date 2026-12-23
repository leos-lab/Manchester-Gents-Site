import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { Image } from 'expo-image';
import { api } from '../../../src/lib/api';
import { useGutter } from '../../../src/lib/layout';
import { useAuth } from '../../../src/context/AuthContext';
import { useChat } from '../../../src/context/ChatContext';
import { Avatar } from '../../../src/components/Avatar';
import { Button } from '../../../src/components/Button';
import { EmptyState } from '../../../src/components/EmptyState';
import { ClubMark } from '../../../src/components/ClubMark';
import { Icon } from '../../../src/components/Icon';
import { PressableScale } from '../../../src/components/Motion';
import { NotificationToolbar } from '../../../src/components/NotificationBell';
import { PreviewLink } from '../../../src/components/PreviewLink';
import { ScreenInsets, ScrollEdgeFade, useScrollEdge } from '../../../src/components/ScreenInsets';
import { ThemedText } from '../../../src/components/ThemedText';
import {
  CoverAside,
  coverOf,
  CoverShelf,
  Faces,
  Facts,
  NightActions,
  NightBand,
  NightCover,
  NightSentence,
  NightStrip,
  NightSub,
  NightTagline,
  sentenceSize
} from '../../../src/components/night';
import { nightHeadline } from '../../../src/lib/tonight';
import { coverActions, coverAside, nightWhere, placesLine, rsvpStatus, shelfDate, shelfDetail, stripStatus, whoYoullSee } from '../../../src/lib/nights';
import { roomTitle } from '../../../src/lib/chatNames';
import { lastSaidBy } from '../../../src/lib/chatList';
import { coverHeight, useNights } from '../../../src/lib/useNights';
import { addNightToCalendar, confirmGiveBack, galleryHref, nightHref, useNightActions } from '../../../src/lib/useNightActions';
import { tabHref } from '../../../src/lib/tabRoutes';
import { useNightsChanged } from '../../../src/lib/nightEvents';
import { colors, radius, shadows, space, type, MAX_CONTENT_WIDTH } from '../../../src/theme';

const TAB = 'home';
// The centred column under the cover, with its side padding.
const CONTENT_WIDTH = MAX_CONTENT_WIDTH + 2 * space.gutter;

// Home: the night that matters right now, full-bleed under its cover with its
// name, one-liner and details for the moment (src/lib/tonight.js), then what
// goes with that moment, what's waiting in the chats, later nights and past nights.
export default function Home() {
  return (
    <ScreenInsets>
      <HomeScreen />
    </ScreenInsets>
  );
}

function HomeScreen() {
  const router = useRouter();
  const win = useWindowDimensions();
  const headerHeight = useHeaderHeight();
  const gutter = useGutter(space.gutter);
  const edge = useScrollEdge();
  const { user } = useAuth();
  const { rooms } = useChat();
  const runAction = useNightActions(TAB);
  const { overview, error, reload } = useNights();
  const [detail, setDetail] = useState(null); // the lead night's detail (guest list, chat)
  const [admin, setAdmin] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [givingBack, setGivingBack] = useState(false);

  const lead = overview?.lead || null;
  const event = lead?.event || null;
  const leadId = event?.id;

  // The lead night's guest list and chat access (and, once it's past, its
  // photo count: photoCount on the card and the detail).
  const loadDetail = useCallback(() => {
    if (!leadId) return Promise.resolve();
    return api
      .event(leadId)
      .then(({ event: e }) => setDetail(e))
      .catch(() => {});
  }, [leadId]);
  useEffect(() => {
    loadDetail();
  }, [loadDetail]);
  // After Count me in or giving a place back: the lead night's own details
  // (your place, the guest list) too, not just the list.
  useNightsChanged(loadDetail);

  useFocusEffect(
    useCallback(() => {
      if (user?.isAdmin)
        api.admin
          .overview()
          .then(setAdmin)
          .catch(() => {});
    }, [user?.isAdmin])
  );

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([reload(), loadDetail()]);
    setRefreshing(false);
  };

  // Reports and app requests, on the shield.
  const waiting = (admin?.openReports || 0) + (admin?.betaRequests || 0);

  const now = new Date();
  // The detail only counts once it's this night's (it loads after the list).
  const leadDetail = detail && leadId && detail.id === leadId ? detail : null;
  const info = leadDetail ? { ...event, ...leadDetail, cover: event.cover } : event;
  const status = rsvpStatus(info);
  const photoCount = Number.isInteger(info?.photoCount) ? info.photoCount : null;
  const canChat = Boolean(leadDetail?.canChat);
  const words = event ? nightHeadline(event, now, { photoCount: photoCount ?? undefined }) : null;
  const guests = leadDetail?.attendees || [];
  const others = guests.filter((g) => g.id !== user?.id);
  const actions = event ? coverActions(info, { now, status, canChat }) : [];
  const aside = event ? coverAside(info, { now, status, photos: photoCount }) : null;
  const started = event ? new Date(event.startTime) <= now : false;
  // "Who you'll see" shows the faces this week; the cover doesn't repeat them.
  const facesBelow = lead?.phase === 'thisWeek' && others.length > 0;

  const later = (overview?.later || []).slice(0, lead?.phase === 'after' ? 4 : 3);
  const nextUp = lead?.phase === 'after' ? later[0] : null;
  const season = nextUp ? later.slice(1) : later;
  const borrowedCover = season.some((e) => !['own', 'featured'].includes(coverOf(e)?.source));
  // Next up's button, like the night's own: Count me in only while there's a
  // place to ask for (not waitlisted, full or closed).
  const nextStatus = nextUp ? rsvpStatus(nextUp) : null;
  const nextCanRsvp = nextUp ? coverActions(nextUp, { now, status: nextStatus }).some((a) => a.key === 'rsvp') : false;
  const past = (overview?.past || []).slice(0, 8);
  const unread = rooms.filter((r) => r.unread > 0 && !r.muted && !r.closed).slice(0, 3);
  const community = rooms.find((r) => r.kind === 'COMMUNITY');
  const size = sentenceSize(win.width, win.height);
  const wide = win.width >= 640;

  // The details: when and where for the moment, plus your place on announced
  // nights (the website's words: app/events/_lib/moment.js).
  let sub = words?.details || null;
  if (lead?.phase === 'announced' && status === 'CONFIRMED') {
    const names = others.slice(0, 2).map((g) => g.name.split(' ')[0]);
    const rest = Math.max(0, (info.attendeeCount || guests.length) - 1 - names.length);
    sub = `${sub} You’re going${names.length ? `, and so are ${names.join(', ')}${rest ? ` and ${rest} ${rest === 1 ? 'other' : 'others'}` : ''}` : ''}.`;
  } else if (lead?.phase === 'thisWeek' && canChat) {
    sub = `${sub} Say hello in the chat before you get there.`;
  } else if (lead?.phase === 'after') {
    sub =
      status === 'CONFIRMED'
        ? `${sub} Thanks for coming. Find yourself in the photos, and say hello to the gents you met.`
        : `${sub} Have a look at the photos, and say hello to the gents who were there.`;
  }

  // Can't make it? Give the place back from here (it also leaves the chat).
  const giveBack =
    event && !started && (status === 'CONFIRMED' || status === 'WAITLISTED')
      ? {
          label: givingBack ? 'Giving it back…' : status === 'CONFIRMED' ? 'Can’t make it? Give your place back' : 'Leave the waiting list',
          onPress: () =>
            !givingBack &&
            confirmGiveBack(info, {
              going: status === 'CONFIRMED',
              onBusy: setGivingBack,
              onDone: () => Promise.all([reload(), loadDetail()])
            })
        }
      : null;

  return (
    <>
      {/* The cover runs up under the bar: the system's scroll-edge band is off,
          and ScrollEdgeFade puts navy behind the bar once the page scrolls. */}
      <Stack.Screen
        options={{ title: '', headerLargeTitle: false, scrollEdgeEffects: { top: 'hidden', bottom: 'automatic', left: 'automatic', right: 'automatic' } }}
      />
      <NotificationToolbar
        actions={
          user?.isAdmin
            ? [
                {
                  icon: 'shield.lefthalf.filled',
                  label: waiting ? `Admin, ${waiting} waiting for you` : 'Admin',
                  badge: waiting,
                  onPress: () => router.push('/home/admin')
                }
              ]
            : []
        }
      />
      <Animated.ScrollView
        style={styles.screen}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={styles.scroll}
        onScroll={edge.onScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} progressViewOffset={headerHeight} />}
      >
        {error && !overview ? (
          <View style={{ paddingTop: headerHeight }}>
            <EmptyState symbol="wifi.exclamationmark" title="Can’t load the nights" message={error}>
              <Button title="Try again" variant="secondary" onPress={refresh} />
            </EmptyState>
          </View>
        ) : !overview ? (
          <NightCover event={{ id: 'loading' }} height={coverHeight(win)} width={win.width} topInset={headerHeight} column={CONTENT_WIDTH} credit={false}>
            <View style={styles.loadingLine} />
          </NightCover>
        ) : event ? (
          <NightCover
            event={info}
            height={coverHeight(win)}
            width={win.width}
            topInset={headerHeight}
            column={CONTENT_WIDTH}
            aside={aside ? <CoverAside {...aside} people={facesBelow ? null : guests.slice(0, 4)} link={giveBack} align={wide ? 'right' : 'left'} /> : null}
          >
            <NightSentence gold={lead.phase === 'tonight'} size={size} onPress={() => router.push(nightHref(event.id, TAB))}>
              {words?.title || event.title}
            </NightSentence>
            <NightTagline>{words?.tagline}</NightTagline>
            <NightSub>{sub}</NightSub>
            <NightActions actions={actions.length ? actions : [{ key: 'night', label: 'See the night' }]} onAction={(action) => runAction(action, info)} />
          </NightCover>
        ) : (
          <NightCover event={{ id: 'next' }} height={coverHeight(win)} width={win.width} topInset={headerHeight} column={CONTENT_WIDTH}>
            <NightSentence size={size}>The next night is on its way.</NightSentence>
            <NightSub>We’ll send you a notification as soon as it’s announced.</NightSub>
          </NightCover>
        )}

        <View style={[styles.content, gutter]}>
          {facesBelow ? (
            <NightBand title={whoYoullSee(event, now)} sub="Tap anyone to say hello first.">
              <Faces
                people={others}
                max={8}
                onPress={(p) => router.push(tabHref(`/member/${p.id}`, TAB))}
                onMore={() => router.push(nightHref(event.id, TAB))}
              />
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
                        text: 'Post in the night’s chat and we’ll save you a seat.',
                        link: { label: 'Open the chat', onPress: () => runAction({ key: 'chat' }, event) }
                      }
                    : null,
                  {
                    key: 'photos',
                    title: 'Taking photos?',
                    text: 'Add them to the night’s gallery so everyone can find themselves.',
                    link: { label: 'Add your photos', onPress: () => runAction({ key: 'photos' }, event) }
                  },
                  // Only before it starts: a place can't be given back after.
                  status === 'CONFIRMED' && giveBack
                    ? {
                        key: 'cancel',
                        title: 'Can’t make it after all?',
                        text: 'Give your place back so someone on the waiting list can still come. You’ll also leave the night’s chat.',
                        link: { label: 'Give your place back', onPress: giveBack.onPress }
                      }
                    : null
                ]}
              />
            </NightBand>
          ) : null}

          {nextUp ? (
            <NightBand title={`Next up: ${nextUp.title}`} sub={`${nightWhere(nextUp, now)}.${placesLine(nextUp) ? ` ${placesLine(nextUp)}.` : ''}`}>
              <View style={styles.row}>
                {nextStatus === 'CONFIRMED' ? (
                  <Button title="You’re going: see the night" variant="outline" onPress={() => router.push(nightHref(nextUp.id, TAB))} />
                ) : nextStatus === 'WAITLISTED' ? (
                  <Button title="You’re on the waiting list: see the night" variant="outline" onPress={() => router.push(nightHref(nextUp.id, TAB))} />
                ) : nextCanRsvp ? (
                  <Button title="Count me in" onPress={() => router.push(nightHref(nextUp.id, TAB))} />
                ) : (
                  <Button title="See the night" variant="outline" onPress={() => router.push(nightHref(nextUp.id, TAB))} />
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
                    onPress={() => router.push(tabHref(`/chat/${room.id}`, TAB))}
                    style={styles.listRow}
                    accessibilityRole="button"
                    accessibilityLabel={`${roomTitle(room)}, ${room.unread} unread`}
                  >
                    {room.kind === 'DIRECT' ? (
                      <Avatar name={room.other?.name} uri={room.other?.photoUrl} size={40} />
                    ) : room.coverImageUrl || room.photoUrl ? (
                      <Image source={{ uri: room.photoUrl || room.coverImageUrl }} style={styles.roomThumb} contentFit="cover" />
                    ) : (
                      <View style={[styles.roomThumb, styles.roomIcon]}>
                        {room.kind === 'COMMUNITY' ? <ClubMark size={24} /> : <Icon name={room.kind === 'GROUP' ? 'person.2.fill' : 'calendar'} size={18} color={colors.gold} />}
                      </View>
                    )}
                    <View style={styles.flex}>
                      <ThemedText variant="callout" weight="600" numberOfLines={1}>
                        {roomTitle(room)}
                      </ThemedText>
                      <ThemedText variant="subhead" tone="muted" numberOfLines={1}>
                        {/* Who said it, as in the chat list: "You: " for your own. */}
                        {room.lastBody ? `${lastSaidBy(room, user?.id)}${room.lastBody}` : 'New messages'}
                      </ThemedText>
                    </View>
                    <View style={styles.badge}>
                      <ThemedText variant="caption" tone="navy" weight="700" style={styles.count}>
                        {room.unread > 99 ? '99+' : room.unread}
                      </ThemedText>
                    </View>
                  </PressableScale>
                ))}
              </View>
            </NightBand>
          ) : null}

          {season.length ? (
            // "Further ahead", not "this season": the next one can be months away (L17).
            // The cover note only shows when one of them is still borrowing a cover.
            <NightBand
              title="Further ahead"
              sub={borrowedCover ? 'A night gets its own cover once it’s announced.' : null}
              action="All nights"
              onAction={() => router.push('/events')}
            >
              <View style={styles.strips}>
                {season.map((e) => (
                  <PreviewLink
                    key={e.id}
                    href={nightHref(e.id, TAB)}
                    menu={[
                      { title: 'Add to calendar', icon: 'calendar.badge.plus', onPress: () => addNightToCalendar(e) },
                      { title: 'See the night', icon: 'arrow.up.right.square', onPress: () => router.push(nightHref(e.id, TAB)) }
                    ]}
                  >
                    <NightStrip event={e} when={nightWhere(e, now)} status={stripStatus(e)} />
                  </PreviewLink>
                ))}
              </View>
            </NightBand>
          ) : null}

          {past.length ? (
            <NightBand title="Past nights" sub="Every night by its cover. Open one for its photos.">
              <CoverShelf
                gutter={gutter}
                width={wide ? 168 : 138}
                items={past.map((e) => ({ event: e, date: shelfDate(e, now), detail: shelfDetail(e) }))}
                hrefFor={(e) => galleryHref(e.id, TAB)}
              />
            </NightBand>
          ) : null}

          {community ? (
            <PressableScale onPress={() => router.push(tabHref(`/chat/${community.id}`, TAB))} style={styles.community} accessibilityRole="button">
              <View style={styles.communityIcon}>
                <ClubMark size={28} />
              </View>
              <View style={styles.flex}>
                <ThemedText variant="callout" weight="600">
                  Community chat
                </ThemedText>
                <ThemedText variant="subhead" tone="muted" numberOfLines={2}>
                  {community.lastBody || 'Say hello to every member of Manchester Gents.'}
                </ThemedText>
              </View>
              <Icon name="chevron.right" size={14} color={colors.textFaint} />
            </PressableScale>
          ) : null}

          <View style={styles.links}>
            <ThemedText variant="subhead" tone="muted" style={styles.link} onPress={() => router.push('/info/guidelines')} accessibilityRole="link">
              Community guidelines
            </ThemedText>
            <ThemedText variant="subhead" tone="muted" style={styles.link} onPress={() => router.push('/info/photography')} accessibilityRole="link">
              Photography notice
            </ThemedText>
          </View>
        </View>
      </Animated.ScrollView>
      <ScrollEdgeFade edge={edge} height={headerHeight + space.xl} />
    </>
  );
}

function AdminTodo({ admin, onOpen }) {
  const next = admin.upcoming?.[0];
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const items = [
    admin.openReports
      ? { key: 'reports', symbol: 'flag.fill', text: `${plural(admin.openReports, 'report', 'reports')} to look at`, path: '/home/admin/reports', urgent: true }
      : null,
    admin.betaRequests
      ? {
          key: 'beta',
          symbol: 'person.badge.plus',
          text: `${plural(admin.betaRequests, 'gent is', 'gents are')} waiting for the app`,
          path: '/home/admin/beta'
        }
      : null,
    admin.newMembers?.length
      ? {
          key: 'members',
          symbol: 'person.badge.plus',
          text: `${plural(admin.newMembers.length, 'new member', 'new members')} this week`,
          path: '/home/admin/members'
        }
      : null,
    next
      ? {
          key: 'event',
          symbol: 'calendar',
          // Not a bare "0 going" (Low 4).
          text: next.confirmed
            ? `${next.title}: ${next.confirmed}${next.capacity ? ` of ${next.capacity}` : ''} going${next.waitlisted ? `, ${next.waitlisted} waiting` : ''}`
            : `${next.title}: nobody going yet`,
          path: `/home/admin/event/${next.id}`
        }
      : null
  ].filter(Boolean);
  if (!items.length) return null;
  return (
    <NightBand title="For the team" action="Admin" onAction={() => onOpen('/home/admin')}>
      <View style={styles.list}>
        {items.map((item) => (
          <PressableScale key={item.key} onPress={() => onOpen(item.path)} style={styles.listRow} accessibilityRole="button">
            <Icon name={item.symbol} size={18} color={item.urgent ? colors.danger : colors.gold} style={styles.rowIcon} />
            <ThemedText variant="callout" weight="600" style={styles.flex}>
              {item.text}
            </ThemedText>
            <Icon name="chevron.right" size={14} color={colors.textFaint} />
          </PressableScale>
        ))}
      </View>
    </NightBand>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  scroll: { paddingBottom: space.tabBarClearance },
  content: { gap: space.xxxl, paddingTop: space.xl, width: '100%', maxWidth: CONTENT_WIDTH, alignSelf: 'center' },
  loadingLine: { height: 120, width: '70%', borderRadius: radius.sm, borderCurve: 'continuous', backgroundColor: colors.placeholder },
  flex: { flex: 1 },
  row: { flexDirection: 'row' },
  strips: { gap: space.md },
  list: { backgroundColor: colors.navyDeep, borderRadius: radius.xs, borderCurve: 'continuous', overflow: 'hidden', boxShadow: shadows.hairlineFaint },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 60 },
  roomThumb: { width: 40, height: 40, borderRadius: radius.xs, borderCurve: 'continuous' },
  roomIcon: { backgroundColor: colors.steel, alignItems: 'center', justifyContent: 'center' },
  rowIcon: { width: 22, height: 22 },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: radius.pill,
    backgroundColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6
  },
  count: { fontVariant: ['tabular-nums'] },
  community: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  communityIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.xs,
    borderCurve: 'continuous',
    backgroundColor: colors.steel,
    alignItems: 'center',
    justifyContent: 'center'
  },
  links: { flexDirection: 'row', justifyContent: 'center', gap: space.xl, flexWrap: 'wrap' },
  link: { ...type.subhead, textDecorationLine: 'underline' }
});
