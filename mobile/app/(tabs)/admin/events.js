import { Pressable, RefreshControl, ScrollView, StyleSheet, Text } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { api } from '../../../src/lib/api';
import { useLoader } from '../../../src/lib/useLoader';
import { Content } from '../../../src/components/Content';
import { Icon } from '../../../src/components/Icon';
import { ListGroup, ListRow } from '../../../src/components/ListGroup';
import { NightRow } from '../../../src/components/admin/AdminUI';
import { countWords, nightRowLines } from '../../../src/components/admin/overview';
import { colors, space } from '../../../src/theme';

// Every night by its cover, as the website's Nights page: coming up, drafts,
// then past nights.
export default function AdminNights() {
  const router = useRouter();
  const { data, refreshing, refresh } = useLoader(() => api.admin.events());
  const now = new Date();
  const events = data?.events || [];
  const future = events.filter((e) => new Date(e.startTime) >= now).reverse();
  const upcoming = future.filter((e) => e.published);
  const drafts = events.filter((e) => !e.published && new Date(e.startTime) >= now).reverse();
  const past = events.filter((e) => new Date(e.startTime) < now);
  const uncovered = upcoming.filter((e) => !e.coverImageUrl);

  const lead = data
    ? `${upcoming.length ? `${countWords(upcoming.length, { capital: true })} ${upcoming.length === 1 ? 'night' : 'nights'} coming up` : 'Nothing coming up'}${
        drafts.length ? ` and ${countWords(drafts.length)} ${drafts.length === 1 ? 'draft' : 'drafts'}` : ''
      }.${uncovered.length === 1 ? ` ${uncovered[0].title} still needs a cover.` : uncovered.length > 1 ? ` ${countWords(uncovered.length, { capital: true })} still need a cover.` : ''}`
    : null;

  const row = (e) => <NightRow key={e.id} event={e} line={nightRowLines(e, now)} onPress={() => router.push(`/admin/event/${e.id}`)} />;

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => router.push('/admin/event-form')} hitSlop={12} accessibilityRole="button" accessibilityLabel="Plan a night">
              <Icon name="plus" size={22} color={colors.gold} />
            </Pressable>
          )
        }}
      />
      <ScrollView
        style={styles.screen}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} />}
      >
        <Content style={styles.content}>
          {lead ? <Text style={styles.lead}>{lead}</Text> : null}
          <ListGroup title="Coming up">
            {upcoming.length ? upcoming.map(row) : <ListRow title="Nothing is published yet." />}
            <ListRow symbol="plus.circle" title="Plan a night" onPress={() => router.push('/admin/event-form')} />
          </ListGroup>
          {drafts.length ? <ListGroup title="Drafts" sub="Only admins can see these.">{drafts.map(row)}</ListGroup> : null}
          {past.length ? <ListGroup title="Past nights">{past.map(row)}</ListGroup> : null}
        </Content>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { padding: space.lg, gap: space.xl, paddingBottom: 140 },
  lead: { color: colors.textMuted, fontSize: 16, lineHeight: 22 }
});
