import { StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { privateImage } from '../../../../src/lib/api';
import { SheetCancel } from '../../../../src/components/SheetCancel';
import { colors, space, type } from '../../../../src/theme';

// One member photo full size, for admins (a member's details: the reference
// photo uncropped, or their profile photo). A full-screen modal route rather
// than an RN Modal, so it gets the system's presentation, Done button and
// iPhone Duo behaviour (E6).
//   ?src=<path or URL>&private=1 (a reference photo, loaded with the app's
//   token)&label=Reference photo
export default function MemberPhoto() {
  const { src, private: isPrivate, label } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const source = src ? (isPrivate === '1' ? privateImage(String(src)) : { uri: String(src) }) : null;
  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: label ? String(label) : '' }} />
      <SheetCancel label="Done" />
      {source ? <Image source={source} style={StyleSheet.absoluteFill} contentFit="contain" transition={150} accessibilityLabel={label ? String(label) : 'Photo'} /> : null}
      {isPrivate === '1' ? (
        <Text style={[styles.note, { bottom: insets.bottom + space.lg, left: insets.left + space.lg, right: insets.right + space.lg }]}>
          Only the team sees this photo.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.black },
  note: { position: 'absolute', ...type.footnote, color: colors.textMuted, textAlign: 'center' }
});
