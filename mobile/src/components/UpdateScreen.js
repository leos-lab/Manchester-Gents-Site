import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { barShown, estimateFor, etaText } from '../lib/appUpdate';
import { lastDownloadMs } from '../lib/reopenPlace';
import { colors, radius, space, type, DISPLAY_MAX_SCALE } from '../theme';

const TICK_MS = 250;

// While an update downloads as the app opens (UpdateGate.js). Laid out as the
// maintenance screen (MaintenanceScreen.js).
export function UpdateScreen({ ready }) {
  const insets = useSafeAreaInsets();
  const [estimate] = useState(() => estimateFor(lastDownloadMs()));
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setElapsed(Date.now() - start), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const shown = barShown({ elapsed, estimate, ready });
  const width = useSharedValue(0);
  useEffect(() => {
    width.set(withTiming(shown, { duration: TICK_MS }));
  }, [shown, width]);
  const bar = useAnimatedStyle(() => ({ width: `${width.get() * 100}%` }));

  return (
    <View
      style={[styles.screen, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xl }]}
      onLayout={() => SplashScreen.hideAsync().catch(() => {})}
    >
      <Image source={require('../../assets/images/splash-icon.png')} style={styles.logo} contentFit="contain" />
      <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={DISPLAY_MAX_SCALE}>
        Just a few tweaks
      </Text>
      <Text style={styles.message}>We’re making some small improvements. The app will reopen by itself in a moment.</Text>
      <View style={styles.track} accessibilityRole="progressbar" accessibilityLabel="Updating" accessibilityValue={{ min: 0, max: 100, now: Math.round(shown * 100) }}>
        <Animated.View style={[styles.bar, bar]} />
      </View>
      <Text style={styles.eta}>{ready ? 'Reopening…' : etaText({ elapsed, estimate })}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xxl,
    gap: space.md
  },
  logo: { width: 88, height: 88, marginBottom: space.md },
  title: { ...type.displayM, color: colors.gold, textAlign: 'center' },
  message: { ...type.body, color: colors.text, lineHeight: 24, textAlign: 'center', maxWidth: 420 },
  track: {
    width: '100%',
    maxWidth: 260,
    height: 4,
    marginTop: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.hairline,
    overflow: 'hidden'
  },
  bar: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.gold },
  eta: { ...type.subhead, color: colors.textMuted, textAlign: 'center', fontVariant: ['tabular-nums'] }
});
