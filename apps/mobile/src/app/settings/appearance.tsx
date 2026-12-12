import type { AppSettings } from '@tracking/db';
import { router } from 'expo-router';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { ListRow, Segmented, T } from '../../components/ui';
import { useApp } from '../../state/app';

export default function AppearanceScreen() {
  const { settings, setSetting } = useApp();
  return (
    <Screen title="Appearance">
      <T v="titleMd">App theme</T>
      <Segmented<AppSettings['theme']>
        options={[
          { key: 'light', label: 'Light', icon: 'light-mode' },
          { key: 'dark', label: 'Dark', icon: 'dark-mode' },
          { key: 'system', label: 'Same as phone', icon: 'brightness-auto' },
        ]}
        value={settings.theme}
        onChange={(v) => setSetting('theme', v)}
      />
      <T v="titleMd">Map style</T>
      <Segmented<AppSettings['mapStyle']>
        options={[
          { key: 'outdoor', label: 'Outdoor' },
          { key: 'light', label: 'Light map' },
          { key: 'dark', label: 'Night map' },
        ]}
        value={settings.mapStyle}
        onChange={(v) => setSetting('mapStyle', v)}
      />
      <SettingsGroup>
        <ListRow icon="layers" title="Map layers" subtitle="Map type, sport routes, heatmap, wildfires" onPress={() => router.push('/layers')} />
      </SettingsGroup>
    </Screen>
  );
}
