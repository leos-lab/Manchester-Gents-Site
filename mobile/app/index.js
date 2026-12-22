import { Redirect } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { landingPath } from '../src/lib/emailCheck';

// The app launches at "/": members land on Home (or "Check your email" until
// they've confirmed it), everyone else on the welcome screen. The website's
// "Open the app" button links here too.
export default function Index() {
  const { signedIn, user } = useAuth();
  return <Redirect href={landingPath({ signedIn, user })} />;
}
