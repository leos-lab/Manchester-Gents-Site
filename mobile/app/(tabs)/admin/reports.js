import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../../../src/lib/alert';
import { useRouter } from 'expo-router';
import { firstName } from '../../../src/lib/format';
import { api, request } from '../../../src/lib/api';
import { useLoader } from '../../../src/lib/useLoader';
import { clockTime } from '../../../src/lib/tonight';
import { Button } from '../../../src/components/Button';
import { Content } from '../../../src/components/Content';
import { EmptyState } from '../../../src/components/EmptyState';
import { ListGroup, ListRow } from '../../../src/components/ListGroup';
import { Heading } from '../../../src/components/admin/AdminUI';
import { chatPlace, dayLabel, reportedText, reportSubject } from '../../../src/components/admin/overview';
import { colors, radius, space, type } from '../../../src/theme';

const capitalised = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const KIND = { member: 'A member', photo: 'A photo', room: 'A group chat' };

// Reports: chat messages (several reports on one message are handled
// together), then member, photo and group-chat reports, and members banned
// from chat.
export default function AdminReports() {
  const router = useRouter();
  const { data, refreshing, refresh, reload } = useLoader(() => api.admin.reports());
  const [busy, setBusy] = useState(null);

  const act = (item, action) => {
    const labels = {
      dismiss: ['Dismiss this report?', 'The message stays up.', 'Dismiss'],
      remove: ['Remove the message?', 'It disappears for everyone, straight away.', 'Remove'],
      remove_and_ban: [
        `Remove it and ban ${item.message.author?.name || 'the author'}?`,
        'The message disappears and he can’t post in any chat until he’s unbanned.',
        'Remove and ban'
      ]
    }[action];
    Alert.alert(labels[0], labels[1], [
      { text: 'Cancel', style: 'cancel' },
      {
        text: labels[2],
        style: action === 'dismiss' ? 'default' : 'destructive',
        onPress: async () => {
          try {
            // Acting on any report resolves the message's other open reports too.
            await api.admin.actOnReport(item.reports[0].id, action);
            if (action === 'dismiss') {
              for (const r of item.reports.slice(1)) await api.admin.actOnReport(r.id, 'dismiss');
            }
            await reload();
          } catch (e) {
            Alert.alert('Couldn’t update the report', e.message);
          }
        }
      }
    ]);
  };

  // Member, photo and group reports: "Dealt with" or "Dismiss".
  const settle = async (report, action) => {
    setBusy(`${report.id}:${action}`);
    try {
      await request(`/api/v1/admin/content-reports/${encodeURIComponent(report.id)}`, { method: 'POST', body: { action } });
      await reload();
    } catch (e) {
      Alert.alert('Couldn’t update the report', e.message);
    } finally {
      setBusy(null);
    }
  };

  // Where a report leads: the member's admin page, or the night's photos.
  const openTarget = (report) => {
    // No target: the member has since deleted their account.
    if (report.kind === 'member' && report.target) return () => router.push(`/admin/member/${report.targetId}`);
    if (report.kind === 'photo' && report.eventId) return () => router.push(`/admin/photos?eventId=${report.eventId}`);
    return null;
  };

  const items = data?.items || [];
  const others = (data?.contentReports || []).filter((r) => !r.status || r.status === 'OPEN');

  const clear = Boolean(data) && !items.length && !others.length;

  return (
    <ScrollView
      style={styles.screen}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} />}
    >
      {/* Centred when there's nothing but the empty state. */}
      <Content style={styles.content} align={clear && !data.banned.length ? 'center' : 'leading'}>
        {clear ? <EmptyState symbol="checkmark.seal" title="All clear" message="Nothing has been reported." /> : null}

        {items.length ? <Heading>Messages</Heading> : null}
        {items.map((item) => (
          <View key={item.message.id} style={styles.card}>
            <Text style={styles.where}>
              {capitalised(chatPlace(item.message.where))}, {dayLabel(item.message.sentAt)} at {clockTime(item.message.sentAt)}
            </Text>
            <Text style={styles.author}>{item.message.author?.name || 'Deleted account'}</Text>
            <Text style={[styles.body, !item.message.body && styles.removed]} selectable>
              {item.message.body ?? 'Message already removed'}
            </Text>
            {/* A member can edit a message after it's reported: what it said then, and every earlier version. */}
            {reportedText(item.message) !== null ? (
              <View style={styles.history}>
                <Text style={styles.label}>As reported</Text>
                <Text style={styles.body} selectable>
                  {reportedText(item.message)}
                </Text>
              </View>
            ) : null}
            {item.message.edits?.length ? (
              <View style={styles.history}>
                <Text style={styles.label}>Edit history</Text>
                {item.message.edits.map((e, i) => (
                  <View key={`${i}:${e.editedAt}`}>
                    <Text style={[styles.body, !e.body && styles.removed]} selectable>
                      {e.body || 'No caption'}
                    </Text>
                    <Text style={styles.where}>
                      Until {dayLabel(e.editedAt)} at {clockTime(e.editedAt)}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
            {item.reports.map((r) => (
              <Text key={r.id} style={styles.report}>
                Reported by {r.reporter?.name || 'a member'}
                {r.reason ? `: “${r.reason}”` : ''}
              </Text>
            ))}
            <View style={styles.actions}>
              <Button title="Dismiss" variant="secondary" style={styles.flex} onPress={() => act(item, 'dismiss')} />
              <Button title="Remove" variant="danger" style={styles.flex} onPress={() => act(item, 'remove')} />
            </View>
            {item.message.author && !item.message.author.chatBanned ? (
              <>
                <Button title="Remove and ban from chat" variant="ghost" onPress={() => act(item, 'remove_and_ban')} />
                {/* What a ban does, before anyone chooses it. */}
                <Text style={styles.report}>
                  A ban stops {firstName(item.message.author.name) || 'him'} posting in any chat until you lift it. He can still read chats and come to nights.
                </Text>
              </>
            ) : null}
          </View>
        ))}

        {others.length ? <Heading>Other reports</Heading> : null}
        {others.map((r) => {
          const open = openTarget(r);
          const head = (
            <>
              <Text style={styles.where}>
                {KIND[r.kind] || 'A report'}, {dayLabel(r.createdAt)} at {clockTime(r.createdAt)}
              </Text>
              <Text style={styles.body}>
                {r.reporter?.name || 'A member'} reported {reportSubject(r)}.
              </Text>
              {r.reason ? (
                <Text style={styles.report} selectable>
                  “{r.reason}”
                </Text>
              ) : null}
              {open ? <Text style={styles.link}>{r.kind === 'member' ? 'See his details' : 'See the night’s photos'}</Text> : null}
            </>
          );
          return (
            <View key={r.id} style={styles.card}>
              {open ? (
                <Pressable onPress={open} accessibilityRole="button" style={({ pressed }) => [styles.headPress, pressed && styles.pressed]}>
                  {head}
                </Pressable>
              ) : (
                head
              )}
              <View style={styles.actions}>
                <Button
                  title="Dismiss"
                  variant="secondary"
                  style={styles.flex}
                  onPress={() => settle(r, 'dismiss')}
                  loading={busy === `${r.id}:dismiss`}
                  disabled={Boolean(busy)}
                />
                <Button
                  title="Dealt with"
                  style={styles.flex}
                  onPress={() => settle(r, 'resolve')}
                  loading={busy === `${r.id}:resolve`}
                  disabled={Boolean(busy)}
                />
              </View>
            </View>
          );
        })}

        {data?.banned.length ? (
          <ListGroup title="Banned from chat">
            {data.banned.map((m) => (
              <ListRow key={m.id} title={m.name} subtitle="Tap to see his details and unban him." onPress={() => router.push(`/admin/member/${m.id}`)} />
            ))}
          </ListGroup>
        ) : null}
      </Content>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.tabBarClearance },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderCurve: 'continuous', padding: space.lg, gap: space.sm },
  headPress: { gap: space.sm, borderRadius: radius.sm },
  pressed: { opacity: 0.7 },
  where: { ...type.footnote, color: colors.textMuted },
  author: { ...type.subhead, color: colors.gold, fontWeight: '700' },
  body: { ...type.callout, color: colors.text },
  removed: { color: colors.textFaint, fontStyle: 'italic' },
  history: { gap: space.sm, paddingLeft: space.md, borderLeftWidth: 2, borderLeftColor: colors.hairline },
  label: { ...type.footnote, color: colors.textMuted, fontWeight: '600' },
  report: { ...type.subhead, color: colors.textMuted },
  link: { ...type.subhead, color: colors.gold, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: space.md, marginTop: space.sm },
  flex: { flex: 1 }
});
