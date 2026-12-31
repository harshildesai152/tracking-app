import { spacing } from '@tracking/ui-tokens';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { AppModeCard } from '../../components/ModeSwitch';
import { LinkRow, SettingsGroup } from '../../components/SettingsGroup';
import { Button, T } from '../../components/ui';
import { getOrsKey } from '../../lib/providers';
import { SPORT_INFO } from '../../lib/sports';
import { useApp } from '../../state/app';
import { useAccount } from '../../state/useAccount';
import { animateNext } from '../../components/motion';

export default function SettingsScreen() {
  const { settings } = useApp();
  const account = useAccount();
  const [orsKey, setOrsKeySaved] = useState(false);
  useEffect(() => {
    getOrsKey().then((k) => setOrsKeySaved(!!k));
  }, []);
  const [more, setMore] = useState(false);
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

      {/* Build 104: the everyday settings first; the rest waits under More settings. */}
      <SettingsGroup title="You">
        {account.available ? (
          <LinkRow
            icon="account-circle"
            title="Account"
            subtitle={account.email ? `${account.email} • ${account.admin ? 'admin' : account.status === 'approved' ? 'approved' : account.status === 'blocked' ? 'not approved' : 'waiting for approval'}` : 'Not signed in'}
            href="/settings/account"
          />
        ) : null}
        <LinkRow icon="person" title="Profile" subtitle={`${settings.profileName || 'No name yet'} • ${SPORT_INFO[settings.defaultSport].label}`} href="/settings/profile" />
        <LinkRow icon="home" title="Home address" subtitle={settings.homeAddress ? settings.homeAddress.label : 'Not set'} href="/settings/home" />
        <LinkRow icon="people" title="Friends" subtitle="Invite by email, ride and share together" href="/friends" />
      </SettingsGroup>

      <SettingsGroup title="Recording">
        <LinkRow icon="gps-fixed" title="Recording and GPS" subtitle={settings.gpsMode === 'high' ? 'Best GPS' : settings.gpsMode === 'balanced' ? 'Balanced' : 'Battery saver'} href="/settings/recording" />
        <LinkRow icon="motion-photos-auto" title="Auto recording" subtitle={settings.autoRecord ? `On • ${settings.autoRoutes.filter((r) => r.on).length} ${settings.autoRoutes.filter((r) => r.on).length === 1 ? 'route' : 'routes'}` : 'Off'} href="/settings/auto-record" />
        <LinkRow icon="record-voice-over" title="Voice and alerts" subtitle="Spoken directions, vibration, off-route" href="/settings/notifications" />
        <LinkRow icon="cloud-download" title="Offline maps" subtitle="Download areas for use without signal" href="/offline" />
      </SettingsGroup>

      <SettingsGroup title="App">
        <LinkRow icon="palette" title="Appearance" subtitle={`${theme} theme`} href="/settings/appearance" />
        <LinkRow icon="tune" title="Units and app" subtitle={`${settings.units === 'metric' ? 'Kilometres' : 'Miles'} • ${settings.temperatureUnit === 'celsius' ? 'Celsius' : 'Fahrenheit'}`} href="/settings/app" />
        <LinkRow icon="lock" title="Privacy" subtitle={settings.privacyZone ? `Privacy zone ${settings.privacyZone.radius} m` : settings.allowOnlineServices ? 'Online services on' : 'Online services off'} href="/settings/privacy-center" />
        <LinkRow icon="system-update" title="App updates" subtitle={settings.updateCheck ? 'Looks for new versions on its own' : 'Automatic check is off'} href="/settings/updates" />
      </SettingsGroup>

      {!more ? (
        <Button label="More settings" icon="expand-more" kind="ghost" onPress={() => (animateNext(), setMore(true))} />
      ) : (
        <SettingsGroup title="More settings">
          <LinkRow icon="bar-chart" title="Statistics" subtitle="Monthly and yearly totals, personal records" href="/stats" />
          <LinkRow icon="record-voice-over" title="Voice details" subtitle="Voice, volume and how often it speaks" href="/settings/voice" />
          <LinkRow icon="privacy-tip" title="Privacy zone" subtitle={settings.privacyZone ? `${settings.privacyZone.radius} m around a set point` : 'Hide the start and end near your home'} href="/settings/privacy" />
          <LinkRow icon="route" title="Route planning" subtitle={orsKey ? 'Using your openrouteservice key' : 'Free route server, no key needed'} href="/settings/routing" />
          <LinkRow icon="map" title="Offline map preferences" subtitle={settings.offlineDetail === 'full' ? 'Most detail' : 'Space saver'} href="/settings/offline-prefs" />
          <LinkRow icon="vpn-key" title="Map keys" subtitle="Satellite, Ordnance Survey, Finland, wildfires" href="/settings/map-keys" />
          <LinkRow icon="layers" title="Route history" subtitle="Show, join and follow recorded routes" href="/history" />
          <LinkRow icon="file-upload" title="GPX import and export" subtitle="Bring routes and activities in or out" href="/gpx" />
          <LinkRow icon="share" title="Share my location" subtitle="Send your current position once" href="/share-location" />
          <LinkRow icon="storage" title="Storage and backup" subtitle="Space used, backup and restore" href="/settings/storage" />
          <LinkRow icon="new-releases" title="What's new" subtitle="Changes in recent versions" href="/settings/whats-new" />
        </SettingsGroup>
      )}
      <T v="bodySm" tone="muted" style={{ textAlign: 'center' }}>{`Tracking App ${Constants.expoConfig?.version ?? ''} (build ${String((Constants.expoConfig?.extra as { buildNumber?: number } | undefined)?.buildNumber ?? 1)})`}</T>
    </Screen>
  );
}
