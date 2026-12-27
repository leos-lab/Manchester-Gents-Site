import { Linking, Pressable, StyleSheet } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { API_URL } from '../config';
import { Alert } from '../lib/alert';
import { colors } from '../theme';
import { ThemedText } from './ThemedText';

// The app has the five promises members agree to; everything else in the
// community guidelines (complaints, illegal content, private photos) is on the
// website. It opens over the app, so a half-filled form underneath is kept.
export function FullGuidelinesLink({ style }) {
  const url = `${API_URL}/guidelines`;
  const open = () =>
    WebBrowser.openBrowserAsync(url, { toolbarColor: colors.navy, controlsColor: colors.gold })
      .catch(() => Linking.openURL(url))
      .catch(() => Alert.alert('Couldn’t open that link'));
  return (
    <Pressable onPress={open} accessibilityRole="link" style={({ pressed }) => [styles.link, pressed && styles.pressed, style]}>
      <ThemedText variant="callout" tone="gold" weight="600">
        Read the full community guidelines
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.6 }
});
