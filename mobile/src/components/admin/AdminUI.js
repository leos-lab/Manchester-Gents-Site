import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Host, Switch } from '@expo/ui';
import DateTimePicker from '@expo/ui/community/datetime-picker';
import { CoverImage } from '../night/CoverImage';
import { Icon } from '../Icon';
import { useCoverResolver } from '../../lib/useCovers';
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
      <Host matchContents colorScheme="dark" seedColor={colors.gold}>
        <Switch value={Boolean(value)} onValueChange={onValueChange} disabled={disabled} />
      </Host>
    </View>
  );
}

const androidLabel = (d) => d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// A date and time in a ListGroup row, with the @expo/ui picker: iOS shows the
// compact native picker inline; Android opens the date dialog, then the time
// dialog. Optional fields can be added and cleared.
export function DateRow({ label, value, onChange, optional, fallback }) {
  const [step, setStep] = useState(null); // Android: 'date' | 'time'
  const [draft, setDraft] = useState(null);
  const ios = process.env.EXPO_OS === 'ios';
  const start = () => value || fallback?.() || new Date();

  const open = () => {
    if (ios) onChange(start());
    else {
      setDraft(start());
      setStep('date');
    }
  };

  return (
    <View style={styles.dateRow}>
      <Text style={styles.switchTitle}>{label}</Text>
      {value ? (
        ios ? (
          <DateTimePicker value={value} mode="datetime" display="compact" onValueChange={(_, d) => d && onChange(d)} themeVariant="dark" accentColor={colors.gold} locale="en_GB" />
        ) : (
          <Pressable onPress={open} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.dateValue}>{androidLabel(value)}</Text>
          </Pressable>
        )
      ) : (
        <TextAction title="Add" onPress={open} />
      )}
      {optional && value ? <TextAction title="Clear" tone="cream" onPress={() => onChange(null)} /> : null}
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
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border
  },
  dateValue: { ...type.callout, color: colors.gold }
});
