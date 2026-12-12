import { OfflineManager } from '@maplibre/maplibre-react-native';
import type { AppSettings } from '@tracking/db';
import Constants from 'expo-constants';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking, Platform } from 'react-native';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { ListRow, Segmented, T } from '../../components/ui';
import { useApp } from '../../state/app';

type Perm = { fg: string; bg: string };

const PERM_LABEL: Record<string, string> = { granted: 'Allowed', denied: 'Not allowed', undetermined: 'Not asked yet' };

export default function AppSettingsScreen() {
  const { settings, setSetting } = useApp();
  const [perm, setPerm] = useState<Perm | null>(null);

  const checkPerm = async () => {
    const [fg, bg] = await Promise.all([Location.getForegroundPermissionsAsync(), Location.getBackgroundPermissionsAsync()]);
    setPerm({ fg: fg.status, bg: bg.status });
  };
  useEffect(() => {
    checkPerm().catch(() => undefined);
  }, []);

  const clearCache = () =>
    Alert.alert('Clear map cache?', 'Map tiles kept from browsing are removed. Your downloaded offline maps, routes and activities stay.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: async () => {
          try {
            await OfflineManager.clearAmbientCache();
            Alert.alert('Map cache cleared');
          } catch (e) {
            Alert.alert('Could not clear the cache', (e as Error).message);
          }
        },
      },
    ]);

  const troubleshoot = async () => {
    await checkPerm().catch(() => undefined);
    const enabled = await Location.hasServicesEnabledAsync().catch(() => true);
    const tips = [
      enabled ? null : 'Location is switched off on your phone. Turn it on in quick settings.',
      perm?.fg !== 'granted' ? 'The app is not allowed to use your location. Allow it in the phone settings.' : null,
      settings.backgroundTracking && perm?.bg !== 'granted' ? 'To record with the screen off, set location access to "Allow all the time".' : null,
      'If recording stops in your pocket, set battery use for Tracking App to "Unrestricted" in the phone settings.',
    ].filter(Boolean);
    Alert.alert('Troubleshooting', tips.join('\n\n'), [
      { text: 'Close', style: 'cancel' },
      { text: 'Open phone settings', onPress: () => Linking.openSettings() },
    ]);
  };

  const release = (Platform.constants as { Release?: string }).Release;

  return (
    <Screen title="App settings">
      <T v="titleMd">Distance and elevation</T>
      <Segmented<AppSettings['units']>
        options={[
          { key: 'metric', label: 'Metric (km, m)' },
          { key: 'imperial', label: 'Imperial (mi, ft)' },
        ]}
        value={settings.units}
        onChange={(v) => setSetting('units', v)}
      />
      <T v="titleMd">Temperature</T>
      <Segmented<AppSettings['temperatureUnit']>
        options={[
          { key: 'celsius', label: 'Celsius' },
          { key: 'fahrenheit', label: 'Fahrenheit' },
        ]}
        value={settings.temperatureUnit}
        onChange={(v) => setSetting('temperatureUnit', v)}
      />
      <SettingsGroup>
        <ListRow icon="navigation" title="Navigation" subtitle="Spoken directions, vibration, rerouting" onPress={() => router.push('/settings/notifications')} />
        <ListRow icon="gps-fixed" title="Recording and GPS" onPress={() => router.push('/settings/recording')} />
        <ListRow icon="cloud-download" title="Offline maps" onPress={() => router.push('/offline')} />
        <ListRow icon="cleaning-services" title="Clear cache" subtitle="Remove map tiles kept from browsing" onPress={clearCache} />
        <ListRow icon="build-circle" title="Troubleshooting" subtitle={perm ? `Location: ${PERM_LABEL[perm.fg] ?? perm.fg}, screen off: ${PERM_LABEL[perm.bg] ?? perm.bg}` : 'Location and battery checks'} onPress={troubleshoot} />
      </SettingsGroup>
      <SettingsGroup>
        <ListRow icon="phone-android" title="Device information" subtitle={Platform.OS === 'android' ? `Android ${release ?? ''} • API level ${Platform.Version}` : `${Platform.OS} ${Platform.Version}`} />
        <ListRow icon="info" title="App version" subtitle={`Version ${Constants.expoConfig?.version ?? 'unknown'}`} />
      </SettingsGroup>
      <T v="bodySm" tone="muted">
        Weather forecasts by Open-Meteo.
      </T>
    </Screen>
  );
}
