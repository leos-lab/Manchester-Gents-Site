import { RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../../../../src/lib/api';
import { halfColumn } from '../../../../src/lib/fit';
import { useLoader } from '../../../../src/lib/useLoader';
import { markTestNights, testNightIds } from '../../../../src/lib/testNights';
import { doorEvent } from '../../../../src/lib/door';
import { Button } from '../../../../src/components/Button';
import { Content } from '../../../../src/components/Content';
import { EmptyState } from '../../../../src/components/EmptyState';
import { ListGroup, ListRow } from '../../../../src/components/ListGroup';
import { CoverImage } from '../../../../src/components/night/CoverImage';
import { useCoverResolver } from '../../../../src/lib/useCovers';
import { NightSentence } from '../../../../src/components/night/NightCover';
import { NightRow, TaskRow, TextAction } from '../../../../src/components/admin/AdminUI';
import { NotificationToolbar } from '../../../../src/components/NotificationBell';
import {
  adminNight,
  adminSentence,
  comingUp,
  comingUpLine,
  countWords,
  needsYou,
  needsYouSub,
  nightActions,
  nightLine
} from '../../../../src/components/admin/overview';
import { colors, radius, space, type } from '../../../../src/theme';

// The admin overview, as on the website (app/admin/page.js): the next night's
// cover and sentence with where it stands, then "Needs you" (the jobs from
// every admin page, as sentences) and "Coming up". Every other admin tool
// is under Tools.
export default function AdminHome() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Open landscape: Needs you and Coming up beside Tools, instead of one
  // capped column with a wide empty band beside the rail (L-R3).
  const usable = width - insets.left - insets.right;
  const twoColumns = usable >= 860;
  // Clear of the tab rail: it's in the side inset on the open Duo; where iOS
  // floats it over the content instead, leave room for it.
  const maxWidth = Math.min(1100, insets.left || insets.right ? usable : usable - RAIL_CLEARANCE);
  // Set widths, not `flex: 1`: the Tools column took its width from its
  // longest line of text, not its half of the row, and ran off the screen.
  const column = twoColumns ? { width: halfColumn({ width: maxWidth, padding: space.lg, gap: space.xl }), gap: space.xl } : styles.stack;
  // The same cover members see, a borrowed one included (N3).
  const coverOf = useCoverResolver();
  const { data, error, refreshing, refresh } = useLoader(async () => {
    const [overview, all, reports, beta, sent, testIds] = await Promise.all([
      api.admin.overview(),
      api.admin
        .events()
        .then((r) => r.events)
        .catch(() => null),
      api.admin.reports().catch(() => null),
      api.admin
        .betaRequests()
        .then((r) => r.pending)
        .catch(() => []),
      api.admin
        .announcements()
        .then((r) => r.announcements)
        .catch(() => []),
      // Which nights are test nights (src/lib/testNights.js): they never lead.
      api
        .events('upcoming')
        .then(testNightIds)
        .catch(() => new Set())
    ]);
    const now = new Date();
    const events = markTestNights(all || overview.upcoming, testIds);
    const night = adminNight(events, now);
    const counts = night ? { going: night.event.confirmed ?? 0, waiting: night.event.waitlisted ?? 0, arrived: 0 } : null;
    // On the night and after it, say how many came (from the door list).
    if (night && (night.phase === 'tonight' || night.phase === 'after')) {
      const detail = await api.admin.event(night.event.id).catch(() => null);
      if (detail) counts.arrived = detail.attendees.filter((a) => a.status === 'CONFIRMED' && a.checkedInAt).length;
    }
    const lastReminder = night ? sent.find((a) => a.audience === 'NOT_RSVPED' && a.event?.id === night.event.id)?.createdAt || null : null;
    return {
      overview,
      events,
      night,
      counts,
      lastReminder,
      // Only from a week before a night until a week after it (src/lib/door.js).
      door: doorEvent(events, now.getTime()),
      needs: { reports, beta, events, night, newMembers: overview.newMembers, now },
      upcoming: comingUp(events, night, now),
      reportCount: (reports?.items?.length ?? overview.openReports) + (reports?.contentReports?.length || 0),
      betaCount: beta.length || overview.betaRequests || 0
    };
  });

  const go = (href) => router.push(href);
  const todo = data ? needsYou({ ...data.needs, coverOf }) : [];
  const night = data?.night;
  const actions = night ? nightActions(night.event, night.phase) : [];
  const door = data?.door;

  return (
    <>
      <ScrollView
        style={styles.screen}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} />}
      >
        {/* Content adds the side insets to its padding, inside its width. */}
        <Content style={[styles.content, twoColumns && { maxWidth: maxWidth + insets.left + insets.right }]} align="leading">
          {error && !data ? (
            <EmptyState symbol="exclamationmark.triangle" title="Can’t load the overview" message={error}>
              <Button title="Try again" variant="secondary" onPress={refresh} />
            </EmptyState>
          ) : null}

          {data ? (
            <>
              {night ? (
                <View style={styles.card}>
                  <CoverImage cover={coverOf(night.event)} seed={night.event.id} tone="cover" />
                  <View style={styles.cardBody}>
                    <NightSentence size={width >= 600 ? 44 : 34} gold={night.phase === 'tonight'} maxFontSizeMultiplier={1.4}>
                      {adminSentence(night)}
                    </NightSentence>
                    <Text style={styles.sub}>{nightLine(night.event, night.phase, data.counts, { lastReminder: data.lastReminder })}</Text>
                    {night.event.capacity && night.phase !== 'after' ? (
                      <View
                        style={styles.meter}
                        accessibilityRole="progressbar"
                        accessibilityLabel={`${data.counts.going} of ${night.event.capacity} places taken`}
                        accessibilityValue={{ min: 0, max: night.event.capacity, now: data.counts.going }}
                      >
                        <View style={[styles.meterFill, { width: `${Math.min(100, (data.counts.going / night.event.capacity) * 100)}%` }]} />
                      </View>
                    ) : null}
                    <View style={styles.actions}>
                      {actions[0] ? <Button title={actions[0].label} onPress={() => go(actions[0].href)} style={styles.primary} /> : null}
                      {actions[1] ? <TextAction title={actions[1].label} onPress={() => go(actions[1].href)} /> : null}
                    </View>
                  </View>
                </View>
              ) : (
                <View style={styles.empty}>
                  {/* Only test nights to come: say so, rather than "No nights"
                      above a Coming up list that shows one (L-R1). */}
                  <Text style={styles.emptyTitle}>{data.upcoming.some((e) => e.isTest) ? 'No real nights coming up.' : 'No nights coming up.'}</Text>
                  <Text style={styles.sub}>
                    {data.upcoming.some((e) => e.isTest) ? 'Test nights never lead this page. ' : ''}Plan the next one and it will lead this page, with its
                    cover and the sentence members see.
                  </Text>
                  <Button title="Plan a night" onPress={() => go('/home/admin/event-form')} style={styles.primary} />
                </View>
              )}

              <View style={twoColumns ? styles.columns : styles.stack}>
                <View style={column}>
                  <ListGroup title={night?.phase === 'tonight' ? 'Needs you tonight' : 'Needs you'} sub={needsYouSub(todo.length)}>
                    {todo.length ? todo.map((t) => <TaskRow key={t.key} text={t.text} action={t.action} onPress={() => go(t.href)} />) : null}
                  </ListGroup>

                  <ListGroup title="Coming up" sub={night ? `After ${night.event.title}.` : 'Drafts and nights still to come.'}>
                    {data.upcoming.length ? (
                      data.upcoming.map((e) => (
                        <NightRow key={e.id} event={e} line={comingUpLine(e, undefined, coverOf(e))} onPress={() => go(`/home/admin/event/${e.id}`)} />
                      ))
                    ) : (
                      <ListRow title="Nothing else is planned yet." />
                    )}
                    <ListRow symbol="plus.circle" title="Plan a night" onPress={() => go('/home/admin/event-form')} />
                  </ListGroup>
                </View>

                <View style={column}>
                  <ListGroup title="Tools">
                    <ListRow symbol="calendar" title="Nights" subtitle="Every night, drafts and past nights included." onPress={() => go('/home/admin/events')} />
                    {door ? (
                      <ListRow
                        symbol="checkmark.circle"
                        title="On the door"
                        subtitle={`The door list for ${door.title}.`}
                        onPress={() => go(`/home/admin/door?eventId=${door.id}`)}
                      />
                    ) : null}
                    <ListRow
                      symbol="person.2"
                      title="Members"
                      subtitle={`${data.overview.memberCount} members. Details, admins, and profiles we added for people not signed up yet.`}
                      onPress={() => go('/home/admin/members')}
                    />
                    <ListRow
                      symbol="megaphone"
                      title="Messages"
                      subtitle="Tell members something: sent to phones, and by email if you like."
                      onPress={() => go('/home/admin/announce')}
                    />
                    <ListRow
                      symbol="bell.badge"
                      title="Reminder to people who haven’t replied"
                      subtitle="About the next night, sent to phones or by email."
                      onPress={() => go('/home/admin/reminders')}
                    />
                    <ListRow
                      symbol="flag"
                      title="Reports"
                      subtitle={
                        data.reportCount
                          ? `${countWords(data.reportCount, { capital: true })} waiting.`
                          : 'Messages, members, photos and group chats that were reported.'
                      }
                      onPress={() => go('/home/admin/reports')}
                    />
                    <ListRow
                      symbol="person.badge.plus"
                      title="App access"
                      subtitle={
                        data.betaCount
                          ? `${countWords(data.betaCount, { capital: true })} ${data.betaCount === 1 ? 'gent is' : 'gents are'} waiting for the app.`
                          : 'Requests to test the app.'
                      }
                      onPress={() => go('/home/admin/beta')}
                    />
                    <ListRow
                      symbol="lock.shield"
                      title="Settings"
                      subtitle="The photography notice, the coming-soon page and sign-ins."
                      onPress={() => go('/home/admin/settings')}
                    />
                  </ListGroup>
                </View>
              </View>
            </>
          ) : null}
        </Content>
      </ScrollView>
      {/* The same bell, in the same place, as every other tab (Low 9). After
          the scroll view, which stays the screen's first child. */}
      <NotificationToolbar />
    </>
  );
}

const RAIL_CLEARANCE = 112;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { padding: space.lg, gap: space.xl, paddingBottom: space.tabBarClearance },
  stack: { gap: space.xl },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xl },
  card: {
    minHeight: 300,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: colors.navyDeep,
    justifyContent: 'flex-end'
  },
  cardBody: { padding: space.xl, paddingTop: 96, gap: space.md },
  sub: { ...type.subhead, color: colors.textMuted },
  meter: { height: 4, borderRadius: radius.xxs, backgroundColor: colors.border, overflow: 'hidden', maxWidth: 320 },
  meterFill: { height: 4, backgroundColor: colors.gold },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.lg, marginTop: space.xs },
  primary: { alignSelf: 'flex-start' },
  empty: { gap: space.md, paddingVertical: space.md },
  emptyTitle: { ...type.title2, color: colors.text, fontWeight: '600' }
});
