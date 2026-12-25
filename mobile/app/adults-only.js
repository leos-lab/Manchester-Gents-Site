import { Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { ScreenInsets } from '../src/components/ScreenInsets';
import { Story } from '../src/components/story/Story';
import { useAuth } from '../src/context/AuthContext';
import { Alert } from '../src/lib/alert';
import { adultsOnly } from '../src/lib/story';

const CLUB_EMAIL = 'hello@manchestergents.com';
const NOBODY = { firstName: null, initial: null, night: null, met: [], photos: [] };

// Someone who's told us they're under 18: their account is blocked, so they're
// signed out, and the website refuses them each time they sign in (its
// lib/adultsOnly.js). This says so, instead of asking again.
export default function AdultsOnly() {
  const router = useRouter();
  const { signedIn } = useAuth();
  return (
    <ScreenInsets>
      <Story
        slides={adultsOnly}
        mine={NOBODY}
        busy={null}
        onClose={() => router.dismissTo(signedIn ? '/home' : '/welcome')}
        onEmail={() => Linking.openURL(`mailto:${CLUB_EMAIL}`).catch(() => Alert.alert('Email the club', `Email us at ${CLUB_EMAIL}.`))}
      />
    </ScreenInsets>
  );
}
