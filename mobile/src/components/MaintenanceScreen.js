import { useCallback, useEffect, useState } from 'react';
import { AppState, Modal, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from './Button';
import { checkHealth, leaveMaintenance, useMaintenance } from '../lib/maintenance';
import { colors, space, type, DISPLAY_MAX_SCALE } from '../theme';

const POLL_MS = 20000;

// Covers the whole app while the website is in maintenance. Checks every 20s
// (and when the app comes back to the foreground), then gets out of the way.
// A Modal, so it sits above native screens, sheets and full-screen views too.
export function MaintenanceOverlay() {
  const { active, message } = useMaintenance();
  const insets = useSafeAreaInsets();
  const [checking, setChecking] = useState(false);

  const check = useCallback(async () => {
    setChecking(true);
    try {
      if ((await checkHealth()) === true) leaveMaintenance();
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(check, POLL_MS);
    const sub = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [active, check]);

  return (
    <Modal visible={active} animationType="fade" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={() => {}}>
      <View style={[styles.screen, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xl }]}>
        <Image source={require('../../assets/images/splash-icon.png')} style={styles.logo} contentFit="contain" />
        <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={DISPLAY_MAX_SCALE}>
          Back shortly
        </Text>
        <Text style={styles.message}>
          {message || 'Manchester Gents is down for maintenance. We’ll be back shortly.'}
        </Text>
        <Text style={styles.hint}>This screen closes by itself when we’re back.</Text>
        <View style={styles.buttonRow}>
          <Button title="Try again" variant="secondary" loading={checking} onPress={check} />
        </View>
      </View>
    </Modal>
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
  hint: { ...type.subhead, color: colors.textMuted, textAlign: 'center' },
  buttonRow: { marginTop: space.lg, width: '100%', maxWidth: 320 }
});
