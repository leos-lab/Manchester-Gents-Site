import { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { api } from '../src/lib/api';
import { afterConfirming, confirmProblem } from '../src/lib/emailCheck';
import { Button } from '../src/components/Button';
import { LinkScreen, useLinkScreen } from '../src/components/LinkScreen';
import { ThemedText } from '../src/components/ThemedText';

// Where the "Confirm your email" link opens when the app is on the phone (the
// website's lib/appLinks.js). It confirms the address as the website's page
// does, then carries on into the app. It never signs anyone in: whoever isn't
// is offered Sign in.
// A newer link opened over this one starts afresh (its own `key`).
export default function VerifyEmail() {
  const { token } = useLocalSearchParams();
  return <Confirm key={token} token={token} />;
}

function Confirm({ token }) {
  const { signedIn, refreshMe } = useAuth();
  const { wasIn, leave: carryOn, toSignIn } = useLinkScreen();
  const [view, setView] = useState('checking'); // 'checking' | 'confirmed' | 'problem'
  const [problem, setProblem] = useState(null); // { text, retry }
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!token) {
      carryOn();
      return undefined;
    }
    let gone = false;
    api
      .verifyEmail(String(token))
      .then(async () => {
        // Signed in: on to Home (and the story), or back to "Check your email"
        // if the link was for somebody else's address.
        const next = await afterConfirming({ signedIn, refreshMe });
        if (gone) return;
        if (next === 'in') carryOn();
        else setView('confirmed');
      })
      .catch((error) => {
        if (gone) return;
        setProblem(confirmProblem(error));
        setView('problem');
      });
    return () => {
      gone = true;
    };
  }, [token, attempt, signedIn, refreshMe, carryOn]);

  return (
    <LinkScreen
      sentence={view === 'confirmed' ? 'You’re all set.' : 'Nearly there.'}
      title={view === 'checking' ? 'Confirming your email' : view === 'confirmed' ? 'Email confirmed' : 'That link didn’t work'}
    >
      <ThemedText variant="callout" accessibilityLiveRegion="polite">
        {view === 'checking'
          ? 'One moment…'
          : view === 'confirmed'
            ? signedIn
              ? 'Thanks. Everything’s ready for you.'
              : 'Thanks. Sign in and everything’s ready for you.'
            : problem.text}
      </ThemedText>
      {view === 'confirmed' ? <Button title={signedIn ? 'Carry on' : 'Sign in'} onPress={signedIn ? carryOn : toSignIn} /> : null}
      {view === 'problem' && problem.retry ? (
        <Button
          title="Try again"
          onPress={() => {
            setView('checking');
            setAttempt((n) => n + 1);
          }}
        />
      ) : null}
      {view === 'problem' && !problem.retry ? (
        <Button title={wasIn ? 'Carry on' : signedIn ? 'Get a new link' : 'Sign in to get a new link'} onPress={signedIn ? carryOn : toSignIn} />
      ) : null}
    </LinkScreen>
  );
}
