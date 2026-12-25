import { Commissioner_400Regular, Commissioner_500Medium, Commissioner_600SemiBold, Commissioner_700Bold } from '@expo-google-fonts/commissioner';
import { MonaSans_600SemiBold, MonaSans_700Bold, MonaSans_800ExtraBold } from '@expo-google-fonts/mona-sans';
import { SourceCodePro_500Medium, SourceCodePro_600SemiBold } from '@expo-google-fonts/source-code-pro';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
// Registers the background location task at startup.
import '../lib/location';
import { syncAutoWatch } from '../lib/autoRecord';
import { MusicAskSheet } from '../components/MusicAskSheet';
import { UpdatePrompt } from '../components/UpdatePrompt';
import { AccountGate } from '../components/AccountFlow';
import { account, gateNeeded } from '../lib/account';
import { timelineShare } from '../lib/timelineShare';
import { useAccount } from '../state/useAccount';
import { appUpdate } from '../lib/appUpdate';
import { MusicBar } from '../components/MusicBar';
import { musicPlayer } from '../lib/music/player';
import { refreshReminders } from '../lib/reminders';
import { syncPhoneSteps } from '../lib/steps';
import { groupRide } from '../lib/groupRide';
import { setGroupHideZone, setNearbyWanted, startGroupSharing } from '../lib/groupShare';
import { startGroupPush } from '../lib/groupPush';
import { setGroupAlertsOn, startGroupWatch } from '../lib/groupWatch';
import { session } from '../lib/session';
import { AppProvider, useApp } from '../state/app';
import { PlannerProvider } from '../state/planner';

void SplashScreen.preventAutoHideAsync();

function Inner() {
  const { colors, dark, settings, repos } = useApp();
  // While the sign-in cover is up, the app under it takes no touches and is hidden from screen readers.
  const acct = useAccount();
  const locked = gateNeeded(acct);
  useEffect(() => {
    session.configure(settings);
  }, [settings]);
  useEffect(() => {
    musicPlayer.configure({ mode: settings.musicMode });
  }, [settings.musicMode]);
  useEffect(() => {
    setNearbyWanted(settings.groupRides && settings.groupNearby !== 'off');
  }, [settings.groupRides, settings.groupNearby]);
  useEffect(() => {
    setGroupHideZone(settings.groupHideInZone ? settings.privacyZone : null);
  }, [settings.groupHideInZone, settings.privacyZone]);
  useEffect(() => {
    setGroupAlertsOn(settings.groupRides && settings.groupAlerts);
  }, [settings.groupRides, settings.groupAlerts]);
  useEffect(() => {
    musicPlayer.setDurationSink((id, sec) => void repos.music.setDuration(id, sec).catch(() => {}));
    return () => musicPlayer.setDurationSink(null);
  }, [repos]);
  useEffect(() => {
    void session.restore();
    // Picks a group ride back up if one was open when the app closed. Does nothing otherwise.
    void groupRide.restore();
    startGroupSharing();
    startGroupPush();
    startGroupWatch();
    // Email accounts: reads whether the admin requires a login. Changes nothing while that is off.
    account.start();
    void SplashScreen.hideAsync();
    // Sets the daily reminder again in case the phone dropped it, such as after the app was force-stopped.
    refreshReminders();
  }, []);
  const updateOn = useRef(settings.updateCheck);
  updateOn.current = settings.updateCheck;
  useEffect(() => {
    if (settings.updateCheck) void appUpdate.check();
  }, [settings.updateCheck]);
  // All-day steps for the daily step goal: on when allowed, which also sets the phone's hourly reading again.
  useEffect(() => {
    syncPhoneSteps(settings.allDaySteps);
  }, [settings.allDaySteps]);
  // Auto recording: Android lets the watch start only while the app is open, so check now,
  // whenever the app comes back, and each minute while it is open.
  useEffect(() => {
    void syncAutoWatch();
  }, [settings.autoRecord, settings.autoRoutes, locked]);
  // Timelines from friends (build 82): listens only for a signed-in, confirmed email account.
  useEffect(() => {
    if (!locked) timelineShare.sync();
  }, [locked, acct.uid, acct.email, acct.verified, acct.status, acct.loginRequired]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void syncAutoWatch();
      if (st === 'active') void account.refresh();
      if (st === 'active') timelineShare.sync();
      // In-app updates: looks at most every 6 hours, when the app is opened or comes back.
      if (st === 'active' && updateOn.current) void appUpdate.check();
    });
    const t = setInterval(() => {
      if (AppState.currentState === 'active') void syncAutoWatch();
    }, 60_000);
    return () => {
      sub.remove();
      clearInterval(t);
    };
  }, []);
  return (
    <PlannerProvider>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <View
        style={{ flex: 1, backgroundColor: colors.surface }}
        pointerEvents={locked ? 'none' : 'auto'}
        importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={locked}
      >
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.surface }, animation: 'slide_from_right' }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
          <Stack.Screen name="layers" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="share-activity" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="place/new" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
        </Stack>
        <MusicBar inTabs={false} />
      </View>
      <MusicAskSheet />
      <AccountGate />
      <UpdatePrompt />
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
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2F2F7' }}>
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
