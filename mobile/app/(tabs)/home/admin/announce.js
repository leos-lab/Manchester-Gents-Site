import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../../../../src/lib/alert';
import { api } from '../../../../src/lib/api';
import { useLoader } from '../../../../src/lib/useLoader';
import { useDiscardGuard } from '../../../../src/lib/useDiscardGuard';
import { Button } from '../../../../src/components/Button';
import { Content } from '../../../../src/components/Content';
import { Field } from '../../../../src/components/Form';
import { Heading, SwitchRow } from '../../../../src/components/admin/AdminUI';
import { dayLabel, lines } from '../../../../src/components/admin/overview';
import { TestSiteNote } from '../../../../src/components/admin/testSite';
import { adminColors } from '../../../../src/components/admin/tokens';
import { ListGroup, ListRow } from '../../../../src/components/ListGroup';
import { SheetScrollView } from '../../../../src/components/SheetScrollView';
import { colors, radius, space, type } from '../../../../src/theme';

const AUDIENCES = [
  { key: 'ALL', label: 'All members', needsEvent: false },
  { key: 'GOING', label: 'Everyone going', needsEvent: true },
  { key: 'NOT_RSVPED', label: 'Everyone who hasn’t replied', needsEvent: true }
];
const AUDIENCE_LABEL = { ALL: 'To all members', GOING: 'To everyone going', NOT_RSVPED: 'To everyone who hadn’t replied' };

// Messages, as on the website: send something to members' phones (and, if
// asked, by email to members without the app). It's also posted in the
// community chat (all members) or the night's chat (those going).
export default function Announce() {
  const { data, refreshing, refresh, reload } = useLoader(async () => {
    const [{ events }, { announcements }, overview] = await Promise.all([
      api.admin.events(),
      api.admin.announcements(),
      api.admin.overview().catch(() => null)
    ]);
    const recent = Date.now() - 14 * 24 * 3600 * 1000;
    return { events: events.filter((e) => new Date(e.startTime) >= recent).reverse(), announcements, memberCount: overview?.memberCount ?? null };
  });
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [eventId, setEventId] = useState(null); // null = general
  const [audience, setAudience] = useState('ALL');
  const [email, setEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  useDiscardGuard(Boolean(title.trim() || body.trim()), { busy, title: 'Discard this message?', message: 'It hasn’t been sent.' });
  // Set before the count is looked up, so a second tap meanwhile doesn't
  // stack a second confirmation (state alone lands a render too late).
  const asking = useRef(false);
  const event = data?.events.find((e) => e.id === eventId);
  // Who's going, so the test-site warning can stay away when it only goes to
  // test members (the e2e night).
  const [goingGuests, setGoingGuests] = useState(null);
  useEffect(() => {
    setGoingGuests(null);
    if (!eventId || audience !== 'GOING') return undefined;
    let live = true;
    api.admin
      .event(eventId)
      .then((reply) => live && setGoingGuests((reply.attendees || reply.guests || []).filter((a) => !a.status || a.status === 'CONFIRMED')))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [eventId, audience]);

  // Who it goes to, with the number where the screen knows it (finding 6).
  const going = goingGuests ? goingGuests.length : (event?.confirmed ?? null);
  const sendLabel =
    audience === 'ALL'
      ? data?.memberCount
        ? `Send to all ${data.memberCount} members`
        : 'Send to all members'
      : audience === 'GOING'
        ? going
          ? `Send to the ${going} going`
          : 'Send to everyone going'
        : 'Send to everyone who hasn’t replied';

  const regarding = (id) => {
    setEventId(id);
    if (!id) setAudience('ALL');
  };

  // Before anything goes out: who gets it and how many, what lands on their
  // phones, and where else it's posted (M8).
  const send = async () => {
    if (asking.current || busy) return;
    let count = audience === 'ALL' ? data?.memberCount : audience === 'GOING' ? going : null;
    if (audience === 'NOT_RSVPED') {
      asking.current = true;
      setBusy(true);
      // The reminders list knows who hasn't replied about the next night.
      const r = await api.admin.reminders().catch(() => null);
      asking.current = false;
      setBusy(false);
      if (r?.event?.id === eventId) count = r.members.length;
    }
    const people = (n) => `${n} ${n === 1 ? 'member' : 'members'}`;
    const who =
      audience === 'ALL'
        ? count
          ? `all ${people(count)}`
          : 'every member'
        : audience === 'GOING'
          ? count
            ? `the ${count} ${count === 1 ? 'gent' : 'gents'} going to ${event.title}`
            : `everyone going to ${event.title}`
          : count != null
            ? `the ${people(count)} who haven’t replied about ${event.title}`
            : `everyone who hasn’t replied about ${event.title}`;
    const where = audience === 'ALL' ? ' It’s also posted in the community chat.' : audience === 'GOING' ? ' It’s also posted in the night’s chat.' : '';
    const firstLine = body.trim().split('\n')[0];
    const preview = firstLine.length > 140 ? `${firstLine.slice(0, 137)}…` : firstLine;
    Alert.alert(
      `Send to ${who}?`,
      `On their phones:\n\n${title.trim()}\n“${preview}”\n\nIt goes as a notification${email ? ', and by email to those without the app' : ''}.${where}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send',
          onPress: async () => {
            setBusy(true);
            try {
              const result = await api.admin.announce({ title: title.trim(), body: body.trim(), eventId, audience, email });
              const emailed = result.email ? ` ${result.email.sent + (result.email.queued || 0)} emailed.` : '';
              Alert.alert(
                'Message sent',
                `To ${result.recipients} ${result.recipients === 1 ? 'member' : 'members'}. ${result.delivered} got it on their phone.${emailed}`
              );
              setTitle('');
              setBody('');
              await reload();
            } catch (e) {
              Alert.alert('Couldn’t send', e.message);
            } finally {
              setBusy(false);
            }
          }
        }
      ]
    );
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <SheetScrollView
        style={styles.screen}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.gold} />}
      >
        <Content style={styles.content} align="leading">
          <Field label="Title" value={title} onChangeText={setTitle} maxLength={80} placeholder="For example, Doors open at 7pm" />
          <Field label="Message" value={body} onChangeText={setBody} maxLength={1000} multiline placeholder="What do members need to know?" />

          <Heading>What it’s about</Heading>
          <View style={styles.options}>
            <Option label="The club in general" selected={!eventId} onPress={() => regarding(null)} />
            {data?.events.map((e) => (
              <Option key={e.id} label={e.title} detail={dayLabel(e.startTime)} selected={eventId === e.id} onPress={() => regarding(e.id)} />
            ))}
          </View>

          <Heading>Send to</Heading>
          <View style={styles.options}>
            {AUDIENCES.map((a) => (
              <Option
                key={a.key}
                label={a.label}
                detail={a.needsEvent && !eventId ? 'Choose a night above' : undefined}
                selected={audience === a.key}
                disabled={a.needsEvent && !eventId}
                onPress={() => setAudience(a.key)}
              />
            ))}
          </View>
          <Text style={styles.hint}>
            {audience === 'ALL'
              ? 'Also posted in the community chat.'
              : audience === 'GOING'
                ? 'Also posted in the night’s chat.'
                : 'Sent to phones only, with a link to the night.'}
          </Text>

          <ListGroup>
            <SwitchRow
              title="Email members without the app"
              description="Members who haven’t got the app get it by email instead."
              value={email}
              onValueChange={setEmail}
            />
          </ListGroup>

          <TestSiteNote recipients={audience === 'GOING' ? goingGuests : null} />
          <Button title={sendLabel} onPress={send} loading={busy} disabled={title.trim().length < 2 || body.trim().length < 2} />

          {data?.announcements.length ? (
            <ListGroup title="Sent before">
              {data.announcements.map((a) => (
                <ListRow
                  key={a.id}
                  title={a.title}
                  subtitle={lines(
                    `${AUDIENCE_LABEL[a.audience] || a.audience}${a.event ? ` about ${a.event.title}` : ''}: ${a.recipients} ${a.recipients === 1 ? 'member' : 'members'}.`,
                    `Sent ${dayLabel(a.createdAt)}${a.createdBy ? ` by ${a.createdBy}` : ''}.`
                  )}
                />
              ))}
            </ListGroup>
          ) : null}
        </Content>
      </SheetScrollView>
    </KeyboardAvoidingView>
  );
}

function Option({ label, detail, selected, disabled, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.option, selected && styles.optionSelected, disabled && styles.optionDisabled]}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
    >
      <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]} numberOfLines={1}>
        {label}
      </Text>
      {detail ? <Text style={[styles.optionDetail, selected && styles.optionLabelSelected]}>{detail}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.tabBarClearance },
  options: { gap: space.sm },
  option: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderWidth: 1,
    borderColor: 'transparent'
  },
  optionSelected: { backgroundColor: adminColors.goldWash, borderColor: colors.gold },
  optionDisabled: { opacity: 0.45 },
  optionLabel: { ...type.callout, color: colors.text, fontWeight: '600' },
  optionLabelSelected: { color: colors.gold },
  optionDetail: { ...type.footnote, color: colors.textMuted, marginTop: space.xxs },
  hint: { ...type.subhead, color: colors.textMuted }
});
