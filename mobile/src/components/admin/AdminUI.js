import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Host, Switch } from '@expo/ui';
import DateTimePicker from '@expo/ui/community/datetime-picker';
import { CoverImage } from '../night/CoverImage';
import { Icon } from '../Icon';
import { useCoverResolver } from '../../lib/useCovers';
import { dayLabel } from '../../lib/tonight';
import { colors, fonts, space, type, radius, DISPLAY_MAX_SCALE } from '../../theme';

// Small pieces shared by the admin screens (app/(tabs)/admin/*).

// A night's cover as a small thumbnail: the same cover members see (a
// borrowed one included), or its night-time placeholder.
export function NightThumb({ event, width = 64 }) {
  const coverOf = useCoverResolver();
  const height = Math.round((width * 10) / 16);
  return (
    <View style={[styles.thumb, { width, height }]}>
      <CoverImage cover={coverOf(event)} seed={event.id} tone="none" scale={0.25} />
    </View>
  );
}

// A night in a list: its thumbnail, its name (Thelorin: night names are one
// of the places it belongs) and a line or two about it.
export function NightRow({ event, line, onPress, selected }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, selected && styles.selected, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${event.title}. ${line}`}
    >
      <NightThumb event={event} />
      <View style={styles.text}>
        <Text style={styles.nightName} numberOfLines={2} maxFontSizeMultiplier={DISPLAY_MAX_SCALE}>
          {event.title}
        </Text>
        <Text style={styles.line}>{line}</Text>
      </View>
      {/* The system chevron, as on the Tools rows, so nights read as tappable (L6). */}
      <Icon name="chevron.right" size={13} color={colors.textFaint} />
    </Pressable>
  );
}

// One job in "Needs you": the sentence, then the one action it needs in gold.
export function TaskRow({ text, action, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${text} ${action}`}
    >
      <Text style={styles.task}>{text}</Text>
      <Text style={styles.action}>{action}</Text>
    </Pressable>
  );
}

// A heading between form fields, in the same style as a ListGroup title.
export function Heading({ children }) {
  return (
    <Text style={styles.heading} accessibilityRole="header">
      {children}
    </Text>
  );
}

// A gold text button, for the second action beside a gold button.
export function TextAction({ title, onPress, tone = 'gold', style }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button" style={style}>
      <Text style={[styles.textAction, tone === 'danger' && styles.danger, tone === 'cream' && styles.cream]}>{title}</Text>
    </Pressable>
  );
}

// A setting with a native switch (@expo/ui: SwiftUI Toggle on iOS, Compose
// Switch on Android). Use inside a ListGroup.
export function SwitchRow({ title, description, value, onValueChange, disabled }) {
  return (
    <View style={styles.switchRow}>
      <View style={styles.text}>
        <Text style={[styles.switchTitle, disabled && styles.dim]}>{title}</Text>
        {description ? <Text style={styles.line}>{description}</Text> : null}
      </View>
      <Host matchContents ignoreSafeArea="all" colorScheme="dark" seedColor={colors.gold}>
        <Switch value={Boolean(value)} onValueChange={onValueChange} disabled={disabled} />
      </Host>
    </View>
  );
}

// A date and time in a ListGroup row, written the app's way ("Wednesday 16
// December, 7pm"): the compact iOS picker wrote "16 Dec 2026, 19:00" for one
// field and "16/12/2026, 23:00" for the next (L5). Tapping the date opens
// the @expo/ui picker under the row on iOS (wheels, 12-hour); Android opens
// the date dialog, then the time dialog. Optional fields can be added and
// cleared.
export function DateRow({ label, value, onChange, optional, fallback }) {
  const [step, setStep] = useState(null); // Android: 'date' | 'time'
  const [draft, setDraft] = useState(null);
  const [editing, setEditing] = useState(false); // iOS: the wheels are open
  const ios = process.env.EXPO_OS === 'ios';
  const start = () => value || fallback?.() || new Date();

  const open = () => {
    if (ios) {
      if (!value) onChange(start());
      setEditing(true);
    } else {
      setDraft(start());
      setStep('date');
    }
  };

  return (
    <View style={styles.dateRule}>
      <View style={styles.dateRow}>
        <Text style={styles.switchTitle}>{label}</Text>
        {value ? (
          <Pressable
            onPress={ios ? () => setEditing((e) => !e) : open}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${dayLabel(value, { time: true })}`}
            accessibilityHint={ios ? (editing ? 'Closes the date and time picker' : 'Opens the date and time picker') : 'Changes the date and time'}
            hitSlop={8}
            style={styles.dateValueWrap}
          >
            <Text style={styles.dateValue}>{dayLabel(value, { time: true })}</Text>
          </Pressable>
        ) : (
          <TextAction title="Add" onPress={open} />
        )}
        {optional && value ? (
          <TextAction
            title="Clear"
            tone="cream"
            onPress={() => {
              setEditing(false);
              onChange(null);
            }}
          />
        ) : null}
      </View>
      {ios && editing && value ? (
        <DateTimePicker
          value={value}
          mode="datetime"
          display="spinner"
          onValueChange={(_, d) => d && onChange(d)}
          themeVariant="dark"
          accentColor={colors.gold}
          // Day-month order with a 12-hour clock, like the label above ("en_GB"
          // wheels are 24-hour).
          locale="en_AU"
          timeZoneName="Europe/London"
          style={styles.wheels}
        />
      ) : null}
      {step && draft ? (
        <DateTimePicker
          key={step}
          value={draft}
          mode={step}
          presentation="dialog"
          accentColor={colors.gold}
          onValueChange={(_, d) => {
            if (step === 'date') {
              const next = new Date(d);
              next.setHours(draft.getHours(), draft.getMinutes(), 0, 0);
              setDraft(next);
              setStep('time');
            } else {
              setStep(null);
              onChange(d);
            }
          }}
          onDismiss={() => setStep(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { ...type.headline, color: colors.text, marginTop: space.md, marginHorizontal: space.xs },
  thumb: { borderRadius: radius.xs, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.navyDeep },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border
  },
  selected: { backgroundColor: colors.cardPressed },
  pressed: { backgroundColor: colors.cardPressed },
  text: { flex: 1, gap: 3 },
  nightName: { color: colors.text, fontFamily: fonts.heading, fontSize: 20, lineHeight: 22 },
  line: { ...type.subhead, color: colors.textMuted },
  task: { ...type.subhead, flex: 1, color: colors.text },
  // Plain gold, as links are everywhere else in the app (Low 10).
  action: { ...type.subhead, color: colors.gold, fontWeight: '600', maxWidth: '40%', textAlign: 'right' },
  textAction: { ...type.callout, color: colors.gold, fontWeight: '600' },
  danger: { color: colors.danger },
  cream: { ...type.subhead, color: colors.textMuted, fontWeight: '400' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border
  },
  switchTitle: { ...type.callout, color: colors.text, flex: 1 },
  dim: { opacity: 0.5 },
  dateRule: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    minHeight: 52
  },
  dateValueWrap: { flexShrink: 1 },
  dateValue: { ...type.callout, color: colors.gold, textAlign: 'right' },
  wheels: { height: 216, width: 320, maxWidth: '100%', alignSelf: 'center' }
});
