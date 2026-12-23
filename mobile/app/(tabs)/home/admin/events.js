import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { api } from '../../../../src/lib/api';
import { useLoader } from '../../../../src/lib/useLoader';
import { markTestNights, testNightIds } from '../../../../src/lib/testNights';
import { Content } from '../../../../src/components/Content';
import { EmptyState } from '../../../../src/components/EmptyState';
import { HeaderActions } from '../../../../src/components/HeaderActions';
import { HeaderBack } from '../../../../src/components/HeaderBack';
import { ListGroup, ListRow } from '../../../../src/components/ListGroup';
import { SplitView } from '../../../../src/components/SplitView';
import { NightRow } from '../../../../src/components/admin/AdminUI';
import { countWords, nightOver, nightRowLines } from '../../../../src/components/admin/overview';
import { AdminNight } from '../../../../src/screens/AdminNight';
import { useCoverResolver } from '../../../../src/lib/useCovers';
import { useDefaultSelection, useFoldToStack, useKeptScroll, useSelection, useSplit } from '../../../../src/lib/duo';
import { listHeaderOptions } from '../../../../src/navigation';
import { colors, space, type } from '../../../../src/theme';

// Every night by its cover, as the website's Nights page: coming up, drafts,
// then past nights. With room (iPhone Duo unfolded), the chosen night opens
// beside the list, the next one to start with; folding pushes it, unfolding
// brings it back (src/lib/duo.js), as Members does.
export default function AdminNights() {
  const router = useRouter();
  const split = useSplit();
  const [selected, select] = useSelection('nights');
  const nightHref = (n) => ({
    pathname: '/home/admin/event/[id]',
    params: { id: n.id, pane: 'nights' }
  });
  useFoldToStack({ split, selected, href: nightHref });
  const kept = useKeptScroll('nights', split, { solid: true, largeTitle: false });
  // Test nights flagged (src/lib/testNights.js), so they never lead or nag.
  const { data, refreshing, refresh, reload } = useLoader(async () => {
    const [{ events: list }, testIds] = await Promise.all([
      api.admin.events(),
      api
        .events('upcoming')
        .then(testNightIds)
        .catch(() => new Set())
    ]);
    return { events: markTestNights(list, testIds) };
  });
  const coverOf = useCoverResolver();
  const now = new Date();
  const events = data?.events || [];
  // A night on now stays under Coming up until it's over (its end, or 06:00
  // the morning after), not under Past nights from the moment it starts.
  const future = events.filter((e) => !nightOver(e, now)).reverse();
  const upcoming = future.filter((e) => e.published);
  const drafts = future.filter((e) => !e.published);
  const past = events.filter((e) => nightOver(e, now));
  // Test nights never lead, so they're not a job either (src/lib/testNights.js).
  const uncovered = upcoming.filter((e) => !e.coverImageUrl && !e.isTest);

  // Two panes: open the next real night beside the list rather than an empty pane.
  const first = upcoming.find((e) => !e.isTest) || upcoming[0] || drafts[0] || past[0];
  useDefaultSelection({
    key: 'nights',
    split,
    selected,
    select,
    candidate: first && { id: first.id }
  });

  const lead = data
    ? `${upcoming.length ? `${countWords(upcoming.length, { capital: true })} ${upcoming.length === 1 ? 'night' : 'nights'} coming up` : 'Nothing coming up'}${
        drafts.length ? ` and ${countWords(drafts.length)} ${drafts.length === 1 ? 'draft' : 'drafts'}` : ''
      }.${uncovered.length === 1 ? ` ${uncovered[0].title} still needs a cover.` : uncovered.length > 1 ? ` ${countWords(uncovered.length, { capital: true })} still need a cover.` : ''}`
    : null;

  // A night planned from here opens beside the list (or, folded, pushed
  // with pane=nights so unfolding moves it there).
  const planHref = { pathname: '/home/admin/event-form', params: { pane: 'nights' } };
  const open = (e) => {
    select({ id: e.id });
    if (!split) router.push(nightHref(e));
  };
  const row = (e) => (
    <NightRow key={e.id} event={e} line={nightRowLines(e, now, coverOf(e))} selected={split && selected?.id === e.id} onPress={() => open(e)} />
  );

  const list = (
    <ScrollView
      ref={kept.ref}
      {...kept.scrollProps}
      scrollEventThrottle={32}
      style={styles.screen}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} />}
    >
      <Content style={styles.content} align="leading">
        {lead ? <Text style={styles.lead}>{lead}</Text> : null}
        <ListGroup title="Coming up">
          {upcoming.length ? upcoming.map(row) : <ListRow title="Nothing is published yet." />}
          <ListRow symbol="plus.circle" title="Plan a night" onPress={() => router.push(planHref)} />
        </ListGroup>
        {drafts.length ? (
          <ListGroup title="Drafts" sub="Only admins can see these.">
            {drafts.map(row)}
          </ListGroup>
        ) : null}
        {past.length ? <ListGroup title="Past nights">{past.map(row)}</ListGroup> : null}
      </Content>
    </ScrollView>
  );

  return (
    <>
      <Stack.Screen options={{ title: 'Nights', ...listHeaderOptions(split, kept.largeTitle) }} />
      <HeaderBack />
      <SplitView
        split={split}
        scrolls
        list={list}
        detail={
          selected ? (
            <AdminNight
              key={selected.id}
              id={selected.id}
              embedded
              // Published or unpublished beside the list: move it there too.
              onChanged={reload}
              onRemoved={() => {
                select(null);
                reload();
              }}
            />
          ) : (
            <View style={styles.noNight}>
              <EmptyState symbol="calendar" title="No night open" message="Choose a night from the list." />
            </View>
          )
        }
      />
      {/* Navy prominent toolbar button, as every header action (N1). Only on
          the open screen: in the folded screen's side bar it sat half under
          the tab rail (M-R1), and "Plan a night" is a row in the list anyway.
          Hidden, not unmounted: a removed toolbar leaves its items behind. */}
      <HeaderActions
        actions={[
          {
            key: 'plan',
            label: 'Plan a night',
            icon: 'plus',
            hidden: !split,
            onPress: () => router.push(planHref)
          }
        ]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: {
    padding: space.lg,
    gap: space.xl,
    paddingBottom: space.tabBarClearance
  },
  lead: { ...type.callout, color: colors.textMuted },
  noNight: { flex: 1, justifyContent: 'center', backgroundColor: colors.navy }
});
