import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { colors, radius, space, type, DISPLAY_MAX_SCALE } from '../theme';
import { eventDay } from '../lib/format';
import { Chip } from './Chip';
import { PressableScale } from './Motion';
import { coverPosition } from '../lib/cover';

// Image-led card: cover photo with the date stamped on it. Events without a
// cover get a text-only card. `selected`: the event open beside the list
// (iPhone Duo unfolded).
export function EventCard({ event, onPress, compact = false, selected = false }) {
  const day = eventDay(event.startTime);
  const accent = event.accentColor || event.primaryColor || colors.gold;
  const status =
    event.myRsvp === 'CONFIRMED'
      ? { label: 'You’re going', tone: 'success', symbol: 'checkmark.circle.fill' }
      : event.myRsvp === 'WAITLISTED'
        ? { label: 'Waitlist', tone: 'gold', symbol: 'clock' }
        : event.spotsLeft === 0
          ? { label: 'Full', tone: 'default' }
          : null;

  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${event.title}, ${day.weekday} ${day.day} ${day.month}${status ? `, ${status.label}` : ''}`}
      accessibilityState={{ selected }}
      style={styles.card}
    >
      {event.coverImageUrl ? (
        <>
          <View style={[styles.cover, compact && styles.coverCompact]}>
            <Image source={{ uri: event.coverImageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={coverPosition(event)} transition={200} />
            <View style={styles.shade} />
            <DateStamp day={day} accent={accent} style={styles.dateOnCover} />
          </View>
          <Details event={event} status={status} />
        </>
      ) : (
        // No cover photo: a text-only card, no empty image space.
        <View style={styles.textOnly}>
          <DateStamp day={day} accent={accent} />
          <Details event={event} status={status} style={styles.textOnlyBody} />
        </View>
      )}
      {selected ? <View pointerEvents="none" style={styles.selected} /> : null}
    </PressableScale>
  );
}

function DateStamp({ day, accent, style }) {
  return (
    <View style={[styles.date, { borderColor: accent }, style]}>
      <Text style={styles.dateMonth}>{day.month}</Text>
      <Text style={styles.dateDay}>{day.day}</Text>
      <Text style={styles.dateWeekday}>{day.weekday}</Text>
    </View>
  );
}

function Details({ event, status, style }) {
  return (
    <View style={[styles.body, style]}>
      <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={DISPLAY_MAX_SCALE}>{event.title}</Text>
      {event.subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{event.subtitle}</Text> : null}
      <View style={styles.meta}>
        {event.location ? <Text style={styles.location} numberOfLines={1}>{event.location}</Text> : <View />}
        {status ? <Chip label={status.label} tone={status.tone} symbol={status.symbol} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderCurve: 'continuous', overflow: 'hidden' },
  selected: { ...StyleSheet.absoluteFill, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 2, borderColor: colors.gold },
  // Event covers are 16:9 everywhere (website too).
  cover: { aspectRatio: 16 / 9, justifyContent: 'flex-end' },
  coverCompact: {},
  shade: { ...StyleSheet.absoluteFill, backgroundColor: colors.dim },
  dateOnCover: { position: 'absolute', top: space.md, left: space.md },
  textOnly: { flexDirection: 'row', alignItems: 'flex-start', padding: space.lg, gap: space.lg },
  textOnlyBody: { flex: 1, padding: 0 },
  date: {
    backgroundColor: colors.scrim,
    borderRadius: radius.sm,
    borderCurve: 'continuous',
    borderWidth: 1.5,
    paddingVertical: 6,
    paddingHorizontal: 10,
    alignItems: 'center',
    minWidth: 58
  },
  dateMonth: { ...type.caption, color: colors.gold, fontWeight: '700' },
  dateDay: { ...type.title2, color: colors.text, fontWeight: '700' },
  dateWeekday: { ...type.caption, color: colors.textMuted },
  body: { padding: space.lg, gap: space.xs },
  title: { ...type.displayS, color: colors.gold },
  subtitle: { ...type.tagline, fontSize: 17, lineHeight: 23, color: colors.text },
  meta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: space.sm, gap: space.sm },
  location: { ...type.subhead, color: colors.textMuted, flexShrink: 1 }
});
