import { useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { api } from '../../../src/lib/api';
import { useLoader } from '../../../src/lib/useLoader';
import { dayLabel, lines } from '../../../src/components/admin/overview';
import { TestSiteNote } from '../../../src/components/admin/testSite';
import { MemberAvatar } from '../../../src/components/MemberAvatar';
import { Content } from '../../../src/components/Content';
import { EmptyState } from '../../../src/components/EmptyState';
import { ListGroup, ListRow } from '../../../src/components/ListGroup';
import { useKeyboardDone } from '../../../src/components/KeyboardDone';
import { colors, radius, space } from '../../../src/theme';

// A reminder to people who haven't replied about the next night. It's sent
// to the phones of members with the app, and by email to everyone else.
export default function AdminReminders() {
  const { data, refreshing, refresh } = useLoader(() => api.admin.reminders());
  const [sent, setSent] = useState({});
  const [q, setQ] = useState('');
  const keyboard = useKeyboardDone();
  const term = q.trim().toLowerCase();
  const members = (data?.members || []).filter((m) => !term || m.name.toLowerCase().includes(term));

  const remind = async (member) => {
    setSent((s) => ({ ...s, [member.id]: 'Sending…' }));
    try {
      const result = await api.admin.sendReminder(data.event.id, member.id);
      setSent((s) => ({ ...s, [member.id]: result.via === 'push' ? 'Sent to phone' : 'Emailed' }));
    } catch (e) {
      setSent((s) => ({ ...s, [member.id]: undefined }));
      Alert.alert('Couldn’t send', e.message);
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} />}
    >
      <Content style={styles.content}>
        {data && !data.event ? <EmptyState symbol="calendar" title="No night coming up" message="Publish the next night to send reminders." /> : null}
        {data?.event ? (
          <>
            <Text style={styles.intro}>
              {data.members.length} {data.members.length === 1 ? 'member hasn’t' : 'members haven’t'} replied about {data.event.title} on{' '}
              {dayLabel(data.event.startTime)}.
            </Text>
            {data.members.length > 8 ? (
              <>
                <TextInput
                  {...keyboard.inputProps}
                  style={styles.search}
                  placeholder="Search by name"
                  placeholderTextColor={colors.textFaint}
                  value={q}
                  onChangeText={setQ}
                  autoCorrect={false}
                  clearButtonMode="while-editing"
                />
                {keyboard.bar}
              </>
            ) : null}
            <TestSiteNote />
            <ListGroup footer="Tap someone to remind him. It’s sent to his phone if he has the app, or by email if not.">
              {term && !members.length ? <ListRow title={`No one matches “${q.trim()}”`} /> : null}
              {members.map((m) => (
                <ListRow
                  key={m.id}
                  left={<MemberAvatar member={m} size={36} />}
                  title={m.name}
                  subtitle={lines(
                    m.eventsSignedUp ? `${m.eventsSignedUp} ${m.eventsSignedUp === 1 ? 'night' : 'nights'} with us` : 'No nights yet',
                    m.hasApp ? 'Sent to his phone' : 'Sent by email'
                  )}
                  right={sent[m.id] || <Text style={styles.remind}>Remind</Text>}
                  chevron={false}
                  onPress={sent[m.id] ? undefined : () => remind(m)}
                />
              ))}
            </ListGroup>
          </>
        ) : null}
      </Content>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { padding: space.lg, gap: space.lg, paddingBottom: 140 },
  remind: { color: colors.gold, fontSize: 15, fontWeight: '600' },
  intro: { color: colors.text, fontSize: 16, lineHeight: 23 },
  search: { backgroundColor: colors.card, borderRadius: radius.pill, color: colors.text, fontSize: 16, paddingHorizontal: space.lg, paddingVertical: 12 }
});
