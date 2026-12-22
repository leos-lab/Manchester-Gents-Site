import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { IS_DEV_BUILD } from '../src/config';
import { devSignInDecision } from '../src/lib/devSignIn';
import { colors, space, type } from '../src/theme';

// mcrgents.dev://dev-sign-in?token=<app token>, sent by
// scripts/sim-sign-in.sh so reviewers can test signed-in screens on the
// simulator without typing a password. Development builds only: everywhere
// else this route sends you home and never looks at the token.
export default function DevSignIn() {
  const params = useLocalSearchParams();
  const decision = devSignInDecision({ isDevBuild: IS_DEV_BUILD, token: params.token });
  if (decision.action !== 'validate') return <Redirect href="/" />;
  return <Validate token={decision.token} />;
}

function Validate({ token }) {
  const router = useRouter();
  const { signInWithToken } = useAuth();
  const [error, setError] = useState(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    signInWithToken(token)
      .then(() => router.replace('/'))
      .catch((e) => {
        setError(e.message || 'That token didn’t work.');
        setTimeout(() => router.replace('/'), 2500);
      });
  }, [token, signInWithToken, router]);

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      {error ? (
        <Text style={styles.text} selectable>
          Couldn’t sign in with that link: {error}
        </Text>
      ) : (
        <>
          <ActivityIndicator color={colors.gold} />
          <Text style={styles.text}>Signing in for testing…</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl },
  text: { ...type.subhead, color: colors.textMuted, textAlign: 'center' }
});
