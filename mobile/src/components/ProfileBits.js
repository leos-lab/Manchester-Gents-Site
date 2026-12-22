import { Linking } from 'react-native';

// Opens the Instagram app on the member's profile, or the website if the app
// isn't installed.
export function openInstagram(instagram) {
  if (!instagram) return;
  const app = `instagram://user?username=${encodeURIComponent(instagram.handle)}`;
  Linking.canOpenURL(app)
    .then((ok) => Linking.openURL(ok ? app : instagram.url))
    .catch(() => Linking.openURL(instagram.url));
}
