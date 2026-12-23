import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text } from 'react-native';
import { Alert } from '../../../../src/lib/alert';
import { api } from '../../../../src/lib/api';
import { useLoader } from '../../../../src/lib/useLoader';
import { testNightIds } from '../../../../src/lib/testNights';
import { dayLabel, lines } from '../../../../src/components/admin/overview';
import { firstName } from '../../../../src/lib/format';
import { TestSiteNote } from '../../../../src/components/admin/testSite';
import { MemberAvatar } from '../../../../src/components/MemberAvatar';
import { Content } from '../../../../src/components/Content';
import { EmptyState } from '../../../../src/components/EmptyState';
import { ListGroup, ListRow } from '../../../../src/components/ListGroup';
import { useKeyboardDone } from '../../../../src/components/KeyboardDone';
import { TextInput } from '../../../../src/components/TextInput';
import { colors, radius, shadows, space, type } from '../../../../src/theme';

// A reminder to people who haven't replied about the next night. It's sent
// to the phones of members with the app, and by email to everyone else.
export default function AdminReminders() {
  const { data, refreshing, refresh } = useLoader(async () => {
    const [reminders, testIds] = await Promise.all([
      api.admin.reminders(),
      api
        .events('upcoming')
        .then(testNightIds)
        .catch(() => new Set())
    ]);
    // A test night is never what reminders are about (src/lib/testNights.js);
    // the server skips them too, this covers a server that doesn't yet.
    const isTest = Boolean(reminders.event && (reminders.event.isTest || testIds.has(reminders.event.id)));
    return { ...reminders, testNight: isTest ? reminders.event : null, event: isTest ? null : reminders.event };
  });
  const [sent, setSent] = useState({});
  const [q, setQ] = useState('');
  const keyboard = useKeyboardDone();
  const term = q.trim().toLowerCase();
  const members = (data?.members || []).filter((m) => !term || m.name.toLowerCase().includes(term));

  // Only the Remind button sends, and only after saying how it will go: a
  // mis-tap on a row while scrolling must never message a real member.
  const confirmRemind = (member) => {
    const name = firstName(member.name) || member.name;
    Alert.alert(`Send a reminder to ${name}?`, `He’ll get ${member.hasApp ? 'a notification on his phone' : 'an email'} about ${data.event.title}.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Send', onPress: () => remind(member) }
    ]);
  };

  const remind = async (member) => {
    setSent((s) => ({ ...s, [member.id]: 'Sending…' }));
    try {
      const result = await api.admin.sendReminder(data.event.id, member.id);
      setSent((s) => ({ ...s, [member.id]: result.via === 'push' ? 'Sent' : 'Sent by email' }));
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
      <Content style={styles.content} align={data && !data.event ? 'center' : 'leading'}>
        {data && !data.event ? (
          <EmptyState
            symbol="calendar"
            title="No night coming up"
            message={
              data.testNight
                ? `The next night is ${data.testNight.title}, a test night, so there’s no one to remind. Publish the next real night to send reminders.`
                : 'Publish the next night to send reminders.'
            }
          />
        ) : null}
        {data?.event ? (
          <>
            <Text style={styles.intro}>
              {data.members.length} {data.members.length === 1 ? 'member hasn’t' : 'members haven’t'} replied about {data.event.title} on{' '}
              {dayLabel(data.event.startTime)}. Tap Remind next to someone to send him a nudge; you’ll be asked first.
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
                  autoCapitalize="none"
                  autoCorrect={false}
                  clearButtonMode="while-editing"
                />
                {keyboard.bar}
              </>
            ) : null}
            <TestSiteNote recipients={data.members} />
            <ListGroup footer="A reminder goes to his phone if he has the app, or by email if not.">
              {term && !members.length ? <ListRow title={`No one matches “${q.trim()}”`} /> : null}
              {members.map((m) => (
                <ListRow
                  key={m.id}
                  left={<MemberAvatar member={m} size={36} />}
                  title={m.name}
                  subtitle={lines(
                    m.eventsSignedUp ? `${m.eventsSignedUp} ${m.eventsSignedUp === 1 ? 'night' : 'nights'} with us` : 'No nights yet',
                    sent[m.id] ? null : m.hasApp ? 'Will get a notification' : 'Will get an email'
                  )}
                  right={
                    sent[m.id] ? (
                      <Text style={styles.sent}>{sent[m.id]}</Text>
                    ) : (
                      <Pressable
                        onPress={() => confirmRemind(m)}
                        hitSlop={8}
                        style={({ pressed }) => [styles.remindButton, pressed && styles.pressed]}
                        accessibilityRole="button"
                        accessibilityLabel={`Remind ${m.name}`}
                      >
                        <Text style={styles.remind}>Remind</Text>
                      </Pressable>
                    )
                  }
                  chevron={false}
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
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.tabBarClearance },
  remind: { ...type.subhead, color: colors.gold, fontWeight: '600' },
  remindButton: { paddingHorizontal: space.md, paddingVertical: space.xs + space.xxs, borderRadius: radius.pill, boxShadow: shadows.goldEdge },
  pressed: { opacity: 0.6 },
  sent: { ...type.subhead, color: colors.textMuted },
  intro: { ...type.callout, color: colors.text },
  search: {
    backgroundColor: colors.card,
    borderRadius: radius.pill,
    color: colors.text,
    fontSize: type.callout.fontSize,
    paddingHorizontal: space.lg,
    paddingVertical: space.md
  }
});
