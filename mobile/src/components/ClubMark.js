import { Image } from 'expo-image';

// The club's mark, for the community chat (the same mark the website uses
// for it), sized to `size`.
export function ClubMark({ size = 24 }) {
  return (
    <Image
      source={require('../../assets/images/splash-icon.png')}
      style={{ width: size, height: size }}
      contentFit="contain"
      accessibilityIgnoresInvertColors
      accessible={false}
    />
  );
}
