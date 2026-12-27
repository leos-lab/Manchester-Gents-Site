import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Alert } from '../../../../src/lib/alert';
import { useRouter } from 'expo-router';
import { firstName } from '../../../../src/lib/format';
import { api, privateImage, request } from '../../../../src/lib/api';
import { useLoader } from '../../../../src/lib/useLoader';
import { clockTime } from '../../../../src/lib/tonight';
import { hidePhoto } from '../../../../src/lib/hiddenPhotos';
import { chatPhotoStays, lockWords, pictureState, pictureWords, UNDER_18_STEPS } from '../../../../src/lib/report';
import { LockedPhoto } from '../../../../src/components/admin/LockedPhoto';
import { Button } from '../../../../src/components/Button';
import { Content } from '../../../../src/components/Content';
import { EmptyState } from '../../../../src/components/EmptyState';
import { ListGroup, ListRow } from '../../../../src/components/ListGroup';
import { Heading } from '../../../../src/components/admin/AdminUI';
import { chatPlace, dayLabel, reportedText, reportSubject } from '../../../../src/components/admin/overview';
import { colors, radius, space, type } from '../../../../src/theme';

const capitalised = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const KIND = { member: 'A member', photo: 'A photo', room: 'A group chat' };

// Reports: chat messages (several reports on one message are handled
// together), then member, photo and group-chat reports, and members banned
// from chat. A reported photo is hidden already, and never shown here unless an
// admin asks; one that may show someone under 18 can't be opened at all.
export default function AdminReports() {
  const router = useRouter();
  const { data, refreshing, refresh, reload } = useLoader(() => api.admin.reports());
  const [busy, setBusy] = useState(null);
  const [shown, setShown] = useState(null); // the message or report whose photo an admin chose to look at

  const act = (item, action) => {
    const { photo } = item.message;
    const author = item.message.author?.name;
    const labels = {
      lock: [
        'Lock this photo?',
        `Choose this if anyone in it may be under 18. Nobody can open it, admins included.${author ? ` ${author} can’t post in any chat.` : ''} You’ll see how to report it.`,
        'Lock the photo'
      ],
      dismiss: photo ? ['Put this photo back?', 'Everyone in the chat can see it again.', 'Put it back'] : ['Dismiss this report?', 'The message stays up.', 'Dismiss'],
      remove: photo ? ['Remove the photo for good?', 'It stays hidden from everyone.', 'Remove'] : ['Remove the message?', 'It disappears for everyone, straight away.', 'Remove'],
      remove_and_ban: [
        `Remove it and ban ${item.message.author?.name || 'the author'}?`,
        `The ${photo ? 'photo stays hidden' : 'message disappears'} and they can’t post in any chat until they’re unbanned.`,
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

  const look = (item) =>
    Alert.alert(
      'Look at this photo?',
      'You can decide without seeing it. If anything suggests someone in it may be under 18, don’t look: choose “May be under 18” instead. We keep a note of who looked, and when.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Show the photo', style: 'destructive', onPress: () => setShown(item.message.id) }
      ]
    );

  // Member, photo and group reports: "Dealt with" or "Dismiss". A picture that
  // was hidden when it was reported is put back ("dismiss") or removed for good.
  const settle = async (report, action) => {
    setBusy(`${report.id}:${action}`);
    try {
      await request(`/api/v1/admin/content-reports/${encodeURIComponent(report.id)}`, { method: 'POST', body: { action } });
      if (['lock', 'remove'].includes(action) && report.kind === 'photo') hidePhoto(report.targetId);
      await reload();
    } catch (e) {
      Alert.alert('Couldn’t update the report', e.message);
    } finally {
      setBusy(null);
    }
  };

  const ask = ({ title, body, action }, onPress, style = 'destructive') =>
    Alert.alert(title, body, [
      { text: 'Cancel', style: 'cancel' },
      { text: action, style, onPress }
    ]);
  // Someone in its picture may be under 18: it goes to the locked photos.
  const lock = (report) => ask(lockWords(report.kind, report.target?.name), () => settle(report, 'lock'));
  const remove = (report) => ask(pictureWords(report.kind, 'remove'), () => settle(report, 'remove'));
  const putBack = (report) => ask(pictureWords(report.kind, 'dismiss'), () => settle(report, 'dismiss'), 'default');
  const lookAt = (report) => ask(pictureWords(report.kind, 'look'), () => setShown(report.id));

  // Where a report leads: the member's admin page, or the night's photos.
  const openTarget = (report) => {
    // No target: the member has since deleted their account.
    if (report.kind === 'member' && report.target) return () => router.push(`/home/admin/member/${report.targetId}`);
    if (report.kind === 'photo' && report.eventId) return () => router.push(`/home/admin/photos?eventId=${report.eventId}`);
    return null;
  };

  const items = data?.items || [];
  const others = (data?.contentReports || []).filter((r) => !r.status || r.status === 'OPEN');

  const locked = data?.locked || [];
  const toReport = locked.filter((p) => !p.reportedAt);

  const clear = Boolean(data) && !items.length && !others.length && !locked.length;

  return (
    <ScrollView
      style={styles.screen}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} />}
    >
      {/* Centred when there's nothing but the empty state. */}
      <Content style={styles.content} align={clear && !data.banned.length ? 'center' : 'leading'}>
        {clear ? <EmptyState symbol="checkmark.seal" title="All clear" message="Nothing has been reported." /> : null}

        {locked.length ? <Heading>Locked photos</Heading> : null}
        {toReport.length ? (
          <View style={styles.card}>
            <Text style={styles.body}>Someone in {toReport.length === 1 ? 'this photo' : 'these photos'} may be under 18. Nobody can open {toReport.length === 1 ? 'it' : 'them'}, admins included.</Text>
            <Steps steps={UNDER_18_STEPS} />
          </View>
        ) : null}
        {locked.map((p) => (
          <LockedPhoto key={p.id} photo={p} onSaved={reload} />
        ))}

        {items.length ? <Heading>Messages</Heading> : null}
        {items.map((item) => (
          <View key={item.message.id} style={styles.card}>
            <Text style={styles.where}>
              {capitalised(chatPlace(item.message.where))}, {dayLabel(item.message.sentAt)} at {clockTime(item.message.sentAt)}
            </Text>
            <Text style={styles.author}>{item.message.author?.name || 'Deleted account'}</Text>
            <Text style={[styles.body, !item.message.body && styles.removed]} selectable>
              {item.message.body || (item.message.photo ? 'A photo, hidden from everyone since it was reported' : 'Message already removed')}
            </Text>
            {shown === item.message.id ? (
              <Image
                source={privateImage(`/api/admin/chat-reports/${encodeURIComponent(item.reports[0].id)}/photo`)}
                style={styles.photo}
                contentFit="contain"
                cachePolicy="none"
                accessibilityLabel="The reported photo"
                onError={() => {
                  setShown(null);
                  Alert.alert('That photo can’t be shown.');
                }}
              />
            ) : null}
            {/* A member can edit a message after it's reported: what it said then, and every earlier version. */}
            {reportedText(item.message) ? (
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
            {chatPhotoStays(item.message) ? <Text style={styles.report}>{chatPhotoStays(item.message)}</Text> : null}
            <View style={styles.actions}>
              {chatPhotoStays(item.message) ? null : <Button title={item.message.photo ? 'Put it back' : 'Dismiss'} variant="secondary" style={styles.flex} onPress={() => act(item, 'dismiss')} />}
              <Button title="Remove" variant="danger" style={styles.flex} onPress={() => act(item, 'remove')} />
            </View>
            {item.message.photo ? (
              <>
                <Button title="May be under 18" variant="danger" onPress={() => act(item, 'lock')} />
                {/* Never for one that has been locked. */}
                {shown === item.message.id || item.message.canLook === false ? null : <Button title="Look at the photo" variant="ghost" onPress={() => look(item)} />}
              </>
            ) : null}
            {item.message.author && !item.message.author.chatBanned ? (
              <>
                <Button title="Remove and ban from chat" variant="ghost" onPress={() => act(item, 'remove_and_ban')} />
                {/* What a ban does, before anyone chooses it. */}
                <Text style={styles.report}>
                  A ban stops {firstName(item.message.author.name) || 'them'} posting in any chat until you lift it. They can still read chats and come to nights.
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
              {r.picture ? <Text style={styles.report}>{pictureState(r.picture)}</Text> : null}
              {r.under18 ? <Steps steps={[...UNDER_18_STEPS.slice(0, 3), `Photo or member reference: ${r.targetId}`]} /> : null}
              {open ? <Text style={styles.link}>{r.kind === 'member' ? 'See their details' : 'See the night’s photos'}</Text> : null}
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
              {shown === r.id ? (
                <Image
                  source={privateImage(`/api/v1/admin/content-reports/${encodeURIComponent(r.id)}/photo`)}
                  style={styles.photo}
                  contentFit="contain"
                  cachePolicy="none"
                  accessibilityLabel="The reported photo"
                  onError={() => {
                    setShown(null);
                    Alert.alert('That photo can’t be shown.');
                  }}
                />
              ) : null}
              <View style={styles.actions}>
                {r.picture?.hidden && !r.picture.canPutBack ? null : (
                  <Button
                    title={r.picture?.hidden ? 'Put it back' : 'Dismiss'}
                    variant="secondary"
                    style={styles.flex}
                    onPress={() => (r.picture?.hidden ? putBack(r) : settle(r, 'dismiss'))}
                    loading={busy === `${r.id}:dismiss`}
                    disabled={Boolean(busy)}
                  />
                )}
                {r.picture ? (
                  <Button title="Remove" variant="danger" style={styles.flex} onPress={() => remove(r)} loading={busy === `${r.id}:remove`} disabled={Boolean(busy)} />
                ) : (
                  <Button
                    title="Dealt with"
                    style={styles.flex}
                    onPress={() => settle(r, 'resolve')}
                    loading={busy === `${r.id}:resolve`}
                    disabled={Boolean(busy)}
                  />
                )}
              </View>
              {r.canLock ? <Button title="May be under 18" variant="danger" onPress={() => lock(r)} loading={busy === `${r.id}:lock`} disabled={Boolean(busy)} /> : null}
              {r.picture?.canLook && !r.under18 && shown !== r.id ? <Button title="Look at the photo" variant="ghost" onPress={() => lookAt(r)} disabled={Boolean(busy)} /> : null}
            </View>
          );
        })}

        {data?.banned.length ? (
          <ListGroup title="Banned from chat">
            {data.banned.map((m) => (
              <ListRow key={m.id} title={m.name} subtitle="Tap to see their details and unban them." onPress={() => router.push(`/home/admin/member/${m.id}`)} />
            ))}
          </ListGroup>
        ) : null}
      </Content>
    </ScrollView>
  );
}

function Steps({ steps }) {
  return steps.map((step, i) => (
    <View key={step} style={styles.step}>
      <Text style={[styles.report, styles.number]}>{i + 1}.</Text>
      <Text style={[styles.report, styles.flex]} selectable>
        {step}
      </Text>
    </View>
  ));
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
  flex: { flex: 1 },
  step: { flexDirection: 'row', gap: space.sm },
  number: { minWidth: 18 },
  photo: { width: '100%', aspectRatio: 1, borderRadius: radius.sm }
});
