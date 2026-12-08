import { DMSerifDisplay_400Regular } from '@expo-google-fonts/dm-serif-display';
import {
  Figtree_400Regular,
  Figtree_600SemiBold,
  Figtree_700Bold,
} from '@expo-google-fonts/figtree';
import { Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Analytics } from '@vercel/analytics/react';
import InAppBrowserBanner from '../components/InAppBrowserBanner';
import { readSrc, rememberSrc } from '../lib/marketing-source';
import { useAuthDeepLink } from '../lib/auth-deep-link';
import { installFocusRing } from '../lib/focus-ring';
import { SessionProvider } from '../lib/session';
import { GuidesProvider } from '../lib/use-guides';

// Keep the splash screen up until the design system's fonts (DM Serif
// Display, Figtree) are ready, so headings don't flash in the system face
// before swapping to DM Serif Display a beat later. Calling this at module
// scope means it runs before the first render, which is required — a call
// inside the component body can lose the race with that first render on a
// fast device.
SplashScreen.preventAutoHideAsync().catch(() => {
  // Only rejects if called twice (e.g. Fast Refresh during development);
  // harmless either way, since the screen is already prevented from hiding.
});

// The web keyboard-focus ring (lib/focus-ring.ts); a no-op on native.
installFocusRing();

// A marketing-site link (?src=home_hero) can land on any route, and an OAuth
// sign-in loses the query string, so remember the tag on web. Never throws.
if (Platform.OS === 'web') {
  try {
    rememberSrc(readSrc(new URLSearchParams(window.location.search).get('src')));
  } catch {
    // Not worth failing startup over.
  }
}

export default function RootLayout() {
  // Mounted at the root so an OAuth redirect (or an already-sent magic-link
  // email, if tapped) can complete from any screen, and so a cold launch
  // from either is caught before the first screen renders.
  useAuthDeepLink();

  // useFonts's second element is `error` — set if loading a font failed
  // (bad network on first launch, corrupt cache, etc.) rather than thrown,
  // so a failure here does not crash the app. `fontsReady` treats a load
  // error the same as success: the app must still render in the system
  // face rather than hang on a permanent splash screen waiting for fonts
  // that are never coming. Screens don't need to branch on this — RN
  // silently falls back to the system font for any unresolved
  // fontFamily name.
  const [fontsLoaded, fontError] = useFonts({
    DMSerifDisplay_400Regular,
    Figtree_400Regular,
    Figtree_600SemiBold,
    Figtree_700Bold,
  });
  const fontsReady = fontsLoaded || !!fontError;

  useEffect(() => {
    if (fontsReady) {
      SplashScreen.hideAsync().catch(() => {
        // Nothing useful to do if hiding the splash screen itself fails;
        // the OS will drop it once the app is interactive regardless.
      });
    }
  }, [fontsReady]);

  if (!fontsReady) {
    // Splash screen is still up at this point, so this render is never
    // seen — returning null just avoids mounting the rest of the tree
    // (and its Supabase session bootstrap) a frame early.
    return null;
  }

  return (
    <SafeAreaProvider>
      <SessionProvider>
        <GuidesProvider>
          <InAppBrowserBanner />
          <Stack screenOptions={{ headerShown: false }} />
          {Platform.OS === 'web' && <Analytics />}
        </GuidesProvider>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
