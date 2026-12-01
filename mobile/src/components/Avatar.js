import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { colors, fonts } from '../theme';
import { initial } from '../lib/format';

// A member's round photo. Without one: the first letter of their name in
// Thelorin, cream on steel (the website's Avatar does the same), so every
// member still looks like someone.
// `source` overrides `uri` (e.g. a private photo that needs the app token).
export function Avatar({ name, uri, source, size = 44, ring = false }) {
  const box = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.wrap, box, ring && styles.ring]} accessibilityLabel={name ? `${name}'s photo` : undefined}>
      {source || uri ? (
        <Image source={source || { uri }} style={box} contentFit="cover" transition={150} />
      ) : (
        <Letter name={name} size={size} />
      )}
    </View>
  );
}

// The letter alone, sized to a circle or tile `size` points across. `text`
// replaces it (two letters on the members wall).
export function Letter({ name, text, size, style }) {
  const fontSize = Math.round(size * 0.46);
  return (
    <Text
      style={[styles.letter, { fontSize, lineHeight: Math.round(fontSize * 1.1), paddingTop: Math.round(fontSize * 0.08) }, style]}
      maxFontSizeMultiplier={1}
      accessible={false}
    >
      {text || initial(name)}
    </Text>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.steel, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  ring: { borderWidth: 2, borderColor: colors.gold },
  letter: { fontFamily: fonts.heading, color: colors.cream, textAlign: 'center' }
});
