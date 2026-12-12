import { exportBackup, importBackup, type AppSettings } from '@tracking/db';
import { MAP_ATTRIBUTION, OSM_ATTRIBUTION, WEATHER_ATTRIBUTION } from '@tracking/providers';
import { spacing } from '@tracking/ui-tokens';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Image, Linking, ScrollView, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Button, Card, Chip, Field, ListRow, Notice, SectionTitle, Segmented, T, ToggleRow } from '../../components/ui';
import { getOrsKey, setOrsKey } from '../../lib/providers';
import { shareTextFile } from '../../lib/share';
import { SPORT_INFO, SPORT_ORDER } from '../../lib/sports';
import { useApp } from '../../state/app';
import { usePlanner } from '../../state/planner';

export default function SettingsScreen() {
  const { repos, settings, setSetting, reloadSettings, dataChanged } = useApp();
  const planner = usePlanner();
  const [key, setKey] = useState('');
  const [savedKey, setSavedKey] = useState(false);
  const [name, setName] = useState(settings.profileName);

  useEffect(() => {
    getOrsKey().then((k) => setSavedKey(!!k));
  }, []);

  const set = <K extends keyof AppSettings>(k: K) => (v: AppSettings[K]) => setSetting(k, v);

  const saveKey = async () => {
    await setOrsKey(key.trim());
    setSavedKey(!!key.trim());
    setKey('');
    planner.replan();
    Alert.alert(key.trim() ? 'Key saved' : 'Key removed', key.trim() ? 'It is stored in your phone’s secure storage and only sent to openrouteservice.' : 'Route planning is off until you add a key.');
  };

  const backup = async () => {
    try {
      const b = await exportBackup(repos.db);
      await shareTextFile(JSON.stringify(b), `tracking-app-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json');
    } catch (e) {
      Alert.alert('Backup failed', (e as Error).message);
    }
  };

  const restore = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', '*/*'], copyToCacheDirectory: true });
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return;
    Alert.alert('Restore this backup?', 'Everything currently in the app is replaced by the backup. Photos are not part of a backup.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Restore',
        style: 'destructive',
        onPress: async () => {
          try {
            const text = await FileSystem.readAsStringAsync(asset.uri);
            const r = await importBackup(repos.db, JSON.parse(text));
            await reloadSettings();
            dataChanged();
            Alert.alert('Restored', `${r.rows.toLocaleString()} items were restored.`);
          } catch (e) {
            Alert.alert('Restore failed', (e as Error).message);
          }
        },
      },
    ]);
  };

  return (
    <Screen title="Settings">
      <SectionTitle>Route planning</SectionTitle>
      <Card style={{ gap: spacing.sm }}>
        <T v="titleMd">openrouteservice key</T>
        <T tone="muted">Planning routes on trails uses openrouteservice. Create a free key with your own account, then paste it here.</T>
        {savedKey ? <Notice icon="key">A key is saved on this phone.</Notice> : <Notice tone="warning">No key yet, so the planner cannot draw routes.</Notice>}
        <Field label={savedKey ? 'Replace key' : 'Paste key'} value={key} onChangeText={setKey} autoCapitalize="none" autoCorrect={false} secureTextEntry />
        <Button label={key.trim() ? 'Save key' : savedKey ? 'Remove key' : 'Save key'} kind="tonal" onPress={saveKey} disabled={!key.trim() && !savedKey} />
        <Button label="Get a free key" kind="ghost" icon="open-in-new" onPress={() => Linking.openURL('https://openrouteservice.org/dev/#/signup')} />
      </Card>

      <SectionTitle>You</SectionTitle>
      <Field label="Your name (only shown in the app)" value={name} onChangeText={setName} onBlur={() => setSetting('profileName', name.trim())} />
      <T v="labelMd" tone="muted">
        Main sport
      </T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        {SPORT_ORDER.map((k) => (
          <Chip key={k} label={SPORT_INFO[k].label} icon={SPORT_INFO[k].icon} selected={settings.defaultSport === k} onPress={() => setSetting('defaultSport', k)} />
        ))}
      </ScrollView>
      <ListRow icon="local-fire-department" title="Fitness level" subtitle={`Level ${settings.fitnessLevel} of 5`} onPress={() => router.push('/settings/fitness')} />
      <ListRow icon="record-voice-over" title="Voice navigation" subtitle={settings.voiceEnabled ? 'On' : 'Off'} onPress={() => router.push('/settings/voice')} />
      <ListRow icon="privacy-tip" title="Privacy zone" subtitle={settings.privacyZone ? `${settings.privacyZone.radius} m around a set point` : 'Not set'} onPress={() => router.push('/settings/privacy')} />

      <SectionTitle>Appearance</SectionTitle>
      <T v="labelMd" tone="muted">
        App theme
      </T>
      <Segmented
        options={[
          { key: 'light', label: 'Light', icon: 'light-mode' },
          { key: 'dark', label: 'Dark', icon: 'dark-mode' },
          { key: 'system', label: 'Same as phone', icon: 'brightness-auto' },
        ]}
        value={settings.theme}
        onChange={set('theme')}
      />
      <T v="labelMd" tone="muted">
        Map style
      </T>
      <Segmented options={[{ key: 'outdoor', label: 'Outdoor' }, { key: 'light', label: 'Light map' }, { key: 'dark', label: 'Night map' }]} value={settings.mapStyle} onChange={set('mapStyle')} />
      <ListRow icon="layers" title="Map layers" subtitle="Map type, sport routes, heatmap, wildfires" onPress={() => router.push('/layers')} />
      <ListRow icon="vpn-key" title="Map keys" subtitle="Optional keys for satellite, Ordnance Survey, Finland and wildfires" onPress={() => router.push('/settings/map-keys')} />
      <T v="labelMd" tone="muted">
        Units
      </T>
      <Segmented options={[{ key: 'metric', label: 'Kilometres' }, { key: 'imperial', label: 'Miles' }]} value={settings.units} onChange={set('units')} />

      <SectionTitle>Recording and GPS</SectionTitle>
      <Segmented options={[{ key: 'high', label: 'Best GPS' }, { key: 'balanced', label: 'Balanced' }, { key: 'low-power', label: 'Battery saver' }]} value={settings.gpsMode} onChange={set('gpsMode')} />
      <ToggleRow icon="location-on" title="Record with the screen off" subtitle="Needs location access set to Allow all the time" value={settings.backgroundTracking} onChange={set('backgroundTracking')} />
      <ToggleRow icon="light-mode" title="Keep the screen on while recording" value={settings.keepScreenOn} onChange={set('keepScreenOn')} />
      <ToggleRow icon="alt-route" title="Find a new route when off course" subtitle="Needs a connection and your routing key" value={settings.rerouteEnabled} onChange={set('rerouteEnabled')} />
      <ToggleRow icon="vibration" title="Vibrate at turns" value={settings.hapticTurns} onChange={set('hapticTurns')} />

      <SectionTitle>Online services</SectionTitle>
      <ToggleRow
        icon="cloud"
        title="Weather, place search and trails"
        subtitle="Sends map positions to Open-Meteo, Photon and OpenStreetMap when you use these features. Nothing else leaves your phone."
        value={settings.allowOnlineServices}
        onChange={set('allowOnlineServices')}
      />

      <SectionTitle>Your data</SectionTitle>
      <T tone="muted">Everything is stored only on this phone. There is no account and no cloud copy, so keep a backup.</T>
      <Button label="Export backup" icon="file-download" kind="tonal" onPress={backup} />
      <Button label="Restore from backup" icon="restore" kind="outline" onPress={restore} />

      <SectionTitle>About</SectionTitle>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Image source={require('../../../assets/logo.png')} style={{ width: 48, height: 48 }} accessibilityIgnoresInvertColors />
        <View>
          <T v="titleMd">Tracking App</T>
          <T v="bodySm" tone="muted">Version 0.1</T>
        </View>
      </View>
      <T v="bodySm" tone="muted">{`Tracking App 0.1. ${MAP_ATTRIBUTION}. ${OSM_ATTRIBUTION}. ${WEATHER_ATTRIBUTION}. Routing by openrouteservice. Place search by Photon.`}</T>
    </Screen>
  );
}
