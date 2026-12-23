import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text } from 'react-native';
import { Alert } from '../../../../src/lib/alert';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { api } from '../../../../src/lib/api';
import { useLoader } from '../../../../src/lib/useLoader';
import { useSheetPadding } from '../../../../src/lib/layout';
import { firstName } from '../../../../src/lib/format';
import { lines, nightWhenLine } from '../../../../src/components/admin/overview';
import { ListGroup, ListRow } from '../../../../src/components/ListGroup';
import { SheetCancel } from '../../../../src/components/SheetCancel';
import { colors, space, type } from '../../../../src/theme';

// From a member's page: put him on a night's guest list (as the website's
// "Add to a night" on the member page). `joined` lists nights he's already on.
export default function AddToEvent() {
  const { userId, name = '', joined = '' } = useLocalSearchParams();
  const router = useRouter();
  const padding = useSheetPadding(space.lg);
  const { data } = useLoader(() => api.admin.events());
  const [busy, setBusy] = useState(null);
  const already = new Set(String(joined).split(',').filter(Boolean));
  const first = firstName(name);

  const now = Date.now();
  const events = (data?.events || []).filter((e) => !already.has(e.id));
  const upcoming = events.filter((e) => new Date(e.startTime) >= now).reverse();
  const past = events.filter((e) => new Date(e.startTime) < now).slice(0, 10);

  const add = (event) =>
    Alert.alert(`Add ${first} to ${event.title}?`, 'He goes on the guest list as going.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Add',
        onPress: async () => {
          setBusy(event.id);
          try {
            await api.admin.addGuests(event.id, [userId]);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            router.back();
          } catch (e) {
            Alert.alert(`Couldn’t add ${first}`, e.message);
            setBusy(null);
          }
        }
      }
    ]);

  const row = (e) => (
    <ListRow
      key={e.id}
      title={e.title}
      subtitle={lines(nightWhenLine(e), e.published ? null : 'A draft, so only admins can see it.')}
      right={busy === e.id ? <ActivityIndicator color={colors.gold} /> : undefined}
      onPress={busy ? undefined : () => add(e)}
    />
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, padding]} contentInsetAdjustmentBehavior="never">
      <Stack.Screen options={{ title: first ? `Add ${first} to a night` : 'Add to a night' }} />
      <SheetCancel />
      {!data ? <ActivityIndicator color={colors.gold} style={styles.loading} /> : null}
      {data && !upcoming.length && !past.length ? <Text style={styles.hint}>{first} is already on every night’s guest list.</Text> : null}
      {upcoming.length ? <ListGroup title="Coming up">{upcoming.map(row)}</ListGroup> : null}
      {past.length ? (
        <ListGroup title="Past nights" footer="For someone who came but wasn’t on the list.">
          {past.map(row)}
        </ListGroup>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { paddingTop: space.lg, gap: space.xl },
  loading: { marginVertical: space.xl },
  hint: { ...type.subhead, color: colors.textMuted, textAlign: 'center' }
});
