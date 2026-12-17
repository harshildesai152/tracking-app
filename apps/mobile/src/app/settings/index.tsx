import { spacing } from '@tracking/ui-tokens';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { AppModeCard } from '../../components/ModeSwitch';
import { LinkRow, SettingsGroup } from '../../components/SettingsGroup';
import { T } from '../../components/ui';
import { getOrsKey } from '../../lib/providers';
import { SPORT_INFO } from '../../lib/sports';
import { useApp } from '../../state/app';
import { useAccount } from '../../state/useAccount';

export default function SettingsScreen() {
  const { settings } = useApp();
  const account = useAccount();
  const [orsKey, setOrsKeySaved] = useState(false);
  useEffect(() => {
    getOrsKey().then((k) => setOrsKeySaved(!!k));
  }, []);
  const theme = settings.theme === 'system' ? 'Same as phone' : settings.theme === 'dark' ? 'Dark' : 'Light';

  return (
    <Screen title="Settings">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Image source={require('../../../assets/logo.png')} style={{ width: 52, height: 52 }} accessibilityIgnoresInvertColors />
        <View style={{ flex: 1 }}>
          <T v="titleLg">{settings.profileName || 'Tracking App'}</T>
          <T v="bodySm" tone="muted">
            {account.loginRequired ? 'Your activities stay on this phone.' : 'No account needed. Everything stays on this phone.'}
          </T>
        </View>
      </View>

      <AppModeCard />

      <SettingsGroup title="Your activity">
        <LinkRow icon="bar-chart" title="Statistics" subtitle="Monthly and yearly totals, personal records" href="/stats" />
      </SettingsGroup>

      <SettingsGroup title="You">
        {account.available ? (
          <LinkRow
            icon="account-circle"
            title="Account"
            subtitle={account.email ? `${account.email} • ${account.admin ? 'admin' : account.status === 'approved' ? 'approved' : account.status === 'blocked' ? 'not approved' : 'waiting for approval'}` : 'Not signed in'}
            href="/settings/account"
          />
        ) : null}
        <LinkRow icon="person" title="Profile information" subtitle={`${settings.profileName || 'No name yet'} • ${SPORT_INFO[settings.defaultSport].label} • body and steps`} href="/settings/profile" />
        <LinkRow icon="home" title="Home address" subtitle={settings.homeAddress ? settings.homeAddress.label : 'Not set'} href="/settings/home" />
      </SettingsGroup>

      <SettingsGroup title="Sound and privacy">
        <LinkRow icon="notifications" title="Notifications and alerts" subtitle="Spoken directions, vibration, off-route" href="/settings/notifications" />
        <LinkRow icon="record-voice-over" title="Voice navigation" subtitle="Voice, volume and how often it speaks" href="/settings/voice" />
        <LinkRow icon="library-music" title="Music player" subtitle={`${settings.musicMiniPlayer ? 'Music bar on' : 'Music bar off'} • ${settings.musicMode === 'ask' ? 'asks each time' : settings.musicMode === 'internal' ? 'songs in this app' : 'other music app'}`} href="/settings/music" />
        <LinkRow icon="lock" title="Visibility and privacy" subtitle={settings.allowOnlineServices ? 'Online services on' : 'Online services off'} href="/settings/privacy-center" />
        <LinkRow icon="privacy-tip" title="Privacy zone" subtitle={settings.privacyZone ? `${settings.privacyZone.radius} m around a set point` : 'Hide the start and end near your home'} href="/settings/privacy" />
      </SettingsGroup>

      <SettingsGroup title="App">
        <LinkRow icon="palette" title="Appearance" subtitle={`${theme} theme`} href="/settings/appearance" />
        <LinkRow icon="tune" title="App settings" subtitle={`${settings.units === 'metric' ? 'Kilometres' : 'Miles'} • ${settings.temperatureUnit === 'celsius' ? 'Celsius' : 'Fahrenheit'}`} href="/settings/app" />
        <LinkRow icon="gps-fixed" title="Recording and GPS" subtitle={settings.gpsMode === 'high' ? 'Best GPS' : settings.gpsMode === 'balanced' ? 'Balanced' : 'Battery saver'} href="/settings/recording" />
        <LinkRow icon="motion-photos-auto" title="Auto recording" subtitle={settings.autoRecord ? `On • ${settings.autoRoutes.filter((r) => r.on).length} ${settings.autoRoutes.filter((r) => r.on).length === 1 ? 'route' : 'routes'}` : 'Off • record set trips by themselves'} href="/settings/auto-record" />
        <LinkRow icon="route" title="Route planning" subtitle={orsKey ? 'Using your openrouteservice key' : 'Free route server, no key needed'} href="/settings/routing" />
        <LinkRow icon="map" title="Offline map preferences" subtitle={settings.offlineDetail === 'full' ? 'Most detail' : 'Space saver'} href="/settings/offline-prefs" />
        <LinkRow icon="vpn-key" title="Map keys" subtitle="Satellite, Ordnance Survey, Finland, wildfires" href="/settings/map-keys" />
        <LinkRow icon="storage" title="Used storage" subtitle="Space used, backup and restore" href="/settings/storage" />
      </SettingsGroup>

      <SettingsGroup title="Tools">
        <LinkRow icon="layers" title="Route history" subtitle="Show, join and follow recorded routes" href="/history" />
        <LinkRow icon="build" title="Gear" subtitle="Bikes and shoes, distance and service reminders" href="/gear" />
        <LinkRow icon="cloud-download" title="Offline maps" subtitle="Download map areas for use without signal" href="/offline" />
        <LinkRow icon="file-upload" title="GPX import and export" subtitle="Bring routes and activities in or out" href="/gpx" />
        <LinkRow icon="sos" title="SOS and emergency card" subtitle="Your position, emergency number and contact" href="/sos" />
        {settings.groupRides ? <LinkRow icon="groups" title="Group ride" subtitle="Ride together and see each other live" href="/group" /> : null}
        <LinkRow icon="share" title="Share my location" subtitle="Send your current position once" href="/share-location" />
      </SettingsGroup>

      <SettingsGroup title="About">
        <LinkRow icon="system-update" title="App updates" subtitle={settings.updateCheck ? 'Looks for new versions on its own' : 'Automatic check is off'} href="/settings/updates" />
        <LinkRow icon="new-releases" title="What's new" subtitle="Changes in recent versions" href="/settings/whats-new" />
        <LinkRow icon="gavel" title="Licences and data sources" subtitle="Maps, routing, weather and places" href="/settings/legal" />
      </SettingsGroup>
      <T v="bodySm" tone="muted" style={{ textAlign: 'center' }}>{`Tracking App ${Constants.expoConfig?.version ?? ''} (build ${String((Constants.expoConfig?.extra as { buildNumber?: number } | undefined)?.buildNumber ?? 1)})`}</T>
    </Screen>
  );
}
