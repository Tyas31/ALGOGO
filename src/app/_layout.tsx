import {
  Outfit_400Regular,
  Outfit_500Medium,
  Outfit_600SemiBold,
  useFonts,
} from '@expo-google-fonts/outfit';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { LoadingScreen } from '@/components/loading-screen';
import { DataState } from '@/components/data-state';
import { Colors } from '@/constants/theme';
import { AuthProvider, useAuth } from '@/hooks/use-auth';
import { ProgressProvider, useProgress } from '@/hooks/use-progress';
import { preloadSounds } from '@/lib/sounds';

SplashScreen.preventAutoHideAsync();

/** Lama layar loading dummy saat app dibuka. */
const BOOT_DURATION = 1800;

const theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: Colors.primary,
    background: Colors.surface,
    card: Colors.surface,
    text: Colors.ink,
    border: Colors.line,
  },
};

export default function RootLayout() {
  const [loaded, error] = useFonts({ Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold });
  const fontsReady = loaded || !!error;
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    if (!fontsReady) return;
    SplashScreen.hideAsync();
    preloadSounds();
    const timer = setTimeout(() => setBooting(false), BOOT_DURATION);
    return () => clearTimeout(timer);
  }, [fontsReady]);

  if (!fontsReady) return null;

  return (
    <ThemeProvider value={theme}>
      <StatusBar style="dark" />
      {booting ? (
        <LoadingScreen duration={BOOT_DURATION} />
      ) : (
        <AuthProvider>
          <RootNavigator />
        </AuthProvider>
      )}
    </ThemeProvider>
  );
}

function RootNavigator() {
  const { user, initializing } = useAuth();
  if (initializing) return <DataState />;
  return <ProgressProvider key={user?.uid ?? 'guest'}><RootStack /></ProgressProvider>;
}

function RootStack() {
  const { user, signOut, isAdmin } = useAuth();
  const { loading, error, retry } = useProgress();

  const navigator = user && (loading || error) ? (
    <DataState error={error} retry={retry} onBack={error ? () => { void signOut().catch(retry); } : undefined} />
  ) : (
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.surface } }}>
        <Stack.Protected guard={!user}>
          <Stack.Screen name="login" />
        </Stack.Protected>
        <Stack.Protected guard={!!user}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="lesson/[id]" />
          <Stack.Screen name="quiz/[id]" />
          <Stack.Screen name="friends" />
          <Stack.Protected guard={isAdmin}>
            <Stack.Screen name="admin" />
          </Stack.Protected>
        </Stack.Protected>
      </Stack>
  );

  if (Platform.OS === 'web') {
    return (
      <View style={webStyles.outer}>
        <View style={webStyles.phone}>
          {navigator}
        </View>
      </View>
    );
  }

  return navigator;
}

const webStyles = StyleSheet.create({
  outer: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#ede7de',
    alignItems: 'center',
    justifyContent: 'center',
  },
  phone: {
    width: '100%',
    maxWidth: 420,
    height: '100%',
    backgroundColor: Colors.surface,
    boxShadow: '0 8px 32px rgba(0, 0, 0, 0.14)',
    overflow: 'hidden',
  },
});
