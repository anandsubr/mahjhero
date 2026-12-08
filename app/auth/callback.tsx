import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import Screen from '../../components/Screen';
import { useSession } from '../../lib/session';
import { NEXT_KEY, safeReturnPath } from '../../lib/start';
import { colors, space, type } from '../../lib/theme';

/**
 * Where an OAuth (Google/Apple) redirect lands on the web.
 *
 * `signInWithProvider` sets its redirect to
 * `Linking.createURL('auth/callback')`. On native that URL is intercepted by
 * `openAuthSessionAsync`, so no screen ever renders. On the web the browser
 * genuinely navigates here, and expo-router routes by file, so this route
 * has to exist or the member sees a 404 instead of being signed in.
 *
 * Email sign-in no longer redirects anywhere: verifying a one-time code
 * (`verifySignInCode` in `lib/auth.ts`) completes in whichever screen is
 * already showing the code-entry step, with no browser navigation involved.
 * This route exists purely for OAuth now.
 *
 * The session itself arrives without our help: `lib/supabase.ts` sets
 * `detectSessionInUrl` on web, so supabase-js parses the tokens out of the URL
 * fragment during client init. This screen only waits for that to land and
 * then gets out of the way.
 *
 * Getting out of the way means redirecting to "/", not to a fixed screen:
 * `app/index.tsx` is the one place that decides where a signed-in member
 * lands. This screen only knows a session arrived, not where it should lead.
 */

/**
 * How long to keep waiting after the session provider reports "not signed in".
 *
 * `getSession()` can resolve before supabase-js has finished parsing the URL
 * fragment, which would bounce a member who is about to be signed in straight
 * back to the sign-in screen. Waiting briefly costs a moment on a genuinely
 * failed link and prevents a wrong answer on a good one.
 */
const SETTLE_MS = 1500;

/** The destination sign-in parked before the OAuth redirect (web), re-validated. */
function peekNext(): string | null {
  try {
    return safeReturnPath(sessionStorage.getItem(NEXT_KEY));
  } catch {
    return null;
  }
}

export default function AuthCallback() {
  const { session, loading } = useSession();
  const [settled, setSettled] = useState(false);
  // Read once (render may run twice); cleared as soon as the session lands.
  const [next] = useState(peekNext);
  useEffect(() => {
    if (!session) return;
    try {
      sessionStorage.removeItem(NEXT_KEY);
    } catch {
      // ignore
    }
  }, [session]);

  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);

  if (session) return <Redirect href={(next ?? '/') as never} />;

  if (!loading && settled) {
    return <Redirect href="/sign-in" />;
  }

  return (
    <Screen>
      <View style={styles.centered}>
        <ActivityIndicator
          color={colors.accentColor}
          accessibilityLabel="Signing you in"
        />
        <Text style={styles.message}>Signing you in…</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space[3],
    paddingVertical: space[8],
  },
  message: {
    fontFamily: type.bodyRegular,
    fontSize: type.size.body,
    color: colors.text,
  },
});
