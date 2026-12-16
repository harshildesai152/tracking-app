import type { AppSettings } from '@tracking/db';
import { router } from 'expo-router';
import { InfoTip } from '../../components/InfoTip';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { ListRow, Segmented, T } from '../../components/ui';
import { useApp } from '../../state/app';

export default function OfflinePrefsScreen() {
  const { settings, setSetting } = useApp();
  return (
    <Screen title="Offline map preferences" right={<InfoTip title="Offline map preferences">Choose what new offline downloads include. Less detail saves storage space.</InfoTip>}>
      <T v="titleMd">Map detail</T>
      <Segmented<AppSettings['offlineDetail']>
        options={[
          { key: 'full', label: 'Most detail' },
          { key: 'compact', label: 'Space saver' },
        ]}
        value={settings.offlineDetail}
        onChange={(v) => setSetting('offlineDetail', v)}
      />
      <T v="bodySm" tone="muted">
        {settings.offlineDetail === 'full'
          ? 'Street and path detail up to zoom 14, as far as the 3,000 tile limit allows.'
          : 'Detail up to zoom 12: roads, towns and main paths. About a tenth of the space.'}
      </T>
      <T v="titleMd">Map style to save</T>
      <Segmented<AppSettings['offlineStyle']>
        options={[
          { key: 'app', label: 'Same as app' },
          { key: 'outdoor', label: 'Outdoor' },
          { key: 'light', label: 'Light' },
          { key: 'dark', label: 'Night' },
        ]}
        value={settings.offlineStyle}
        onChange={(v) => setSetting('offlineStyle', v)}
      />
      <SettingsGroup note="National topo maps and satellite images are shown online only. Their terms don't all allow saving them in another app, so they aren't part of offline downloads.">
        <ListRow icon="cloud-download" title="Offline maps" subtitle="Download or delete map areas" onPress={() => router.push('/offline')} />
      </SettingsGroup>
    </Screen>
  );
}
