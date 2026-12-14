import { Commissioner_400Regular, Commissioner_500Medium, Commissioner_600SemiBold, Commissioner_700Bold } from '@expo-google-fonts/commissioner';
import { MonaSans_600SemiBold, MonaSans_700Bold, MonaSans_800ExtraBold } from '@expo-google-fonts/mona-sans';
import { SourceCodePro_500Medium, SourceCodePro_600SemiBold } from '@expo-google-fonts/source-code-pro';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
// Registers the background location task at startup.
import '../lib/location';
import { refreshReminders } from '../lib/reminders';
import { session } from '../lib/session';
import { AppProvider, useApp } from '../state/app';
import { PlannerProvider } from '../state/planner';

void SplashScreen.preventAutoHideAsync();

function Inner() {
  const { colors, dark, settings } = useApp();
  useEffect(() => {
    session.configure(settings);
  }, [settings]);
  useEffect(() => {
    void session.restore();
    void SplashScreen.hideAsync();
    // Sets the daily reminder again in case the phone dropped it, such as after the app was force-stopped.
    refreshReminders();
  }, []);
  return (
    <PlannerProvider>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.surface }, animation: 'slide_from_right' }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        <Stack.Screen name="layers" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="place/new" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      </Stack>
    </PlannerProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    MonaSans_600SemiBold,
    MonaSans_700Bold,
    MonaSans_800ExtraBold,
    Commissioner_400Regular,
    Commissioner_500Medium,
    Commissioner_600SemiBold,
    Commissioner_700Bold,
    SourceCodePro_500Medium,
    SourceCodePro_600SemiBold,
  });
  const loading = (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F7FBEF' }}>
      <ActivityIndicator color="#4F7B00" />
    </View>
  );
  if (!fontsLoaded && !fontError) return loading;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppProvider fallback={loading}>
          <Inner />
        </AppProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
