import { router } from 'expo-router';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { ListRow, ToggleRow } from '../../components/ui';
import { useApp } from '../../state/app';

export default function VisibilityPrivacyScreen() {
  const { settings, setSetting } = useApp();
  return (
    <Screen title="Visibility and privacy" subtitle="What stays on your phone and what can leave it">
      <SettingsGroup title="Your activities" note="There is no account and no server. Activities, routes, photos and your location history are only stored on this phone. Nothing is shared unless you share it yourself.">
        <ListRow icon="privacy-tip" title="Privacy zone" subtitle={settings.privacyZone ? `${settings.privacyZone.radius} m around a set point, left out of shared files` : 'Not set'} onPress={() => router.push('/settings/privacy')} />
        <ListRow icon="home" title="Home address" subtitle={settings.homeAddress ? 'Set, only you can see it' : 'Not set'} onPress={() => router.push('/settings/home')} />
      </SettingsGroup>
      <SettingsGroup title="Online services" note="When this is off, the app works fully offline with saved maps, and no position is sent anywhere. Planning a route sends its points to the route server (the free FOSSGIS server, or openrouteservice if you add your own key).">
        <ToggleRow
          icon="cloud"
          title="Weather, place search, trails and place names"
          subtitle="Sends map positions to Open-Meteo, Photon and OpenStreetMap only when you use these features"
          value={settings.allowOnlineServices}
          onChange={(v) => setSetting('allowOnlineServices', v)}
        />
      </SettingsGroup>
      <SettingsGroup title="Your data">
        <ListRow icon="storage" title="Backup, restore and storage" subtitle="Make a copy of everything, or bring one back" onPress={() => router.push('/settings/storage')} />
      </SettingsGroup>
    </Screen>
  );
}
