import { exportBackup, importBackup } from '@tracking/db';
import { spacing } from '@tracking/ui-tokens';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useCallback, useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { Button, ListRow, T } from '../../components/ui';
import { shareTextFile } from '../../lib/share';
import { useApp } from '../../state/app';

function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

async function sizeOf(uri: string): Promise<number> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) return 0;
    if (!info.isDirectory) return info.size ?? 0;
    const names = await FileSystem.readDirectoryAsync(uri);
    let total = 0;
    for (const n of names) total += await sizeOf(`${uri.replace(/\/$/, '')}/${n}`);
    return total;
  } catch {
    return 0;
  }
}

export default function StorageScreen() {
  const { repos, reloadSettings, dataChanged, dataVersion } = useApp();
  const [sizes, setSizes] = useState<{ db: number; photos: number; maps: number; regions: number } | null>(null);

  const measure = useCallback(async () => {
    const doc = FileSystem.documentDirectory ?? '';
    const [db, photos, regions] = await Promise.all([sizeOf(`${doc}SQLite`), sizeOf(`${doc}photos`), repos.offline.regions()]);
    setSizes({ db, photos, maps: regions.reduce((s, r) => s + (r.bytes || 0), 0), regions: regions.length });
  }, [repos]);
  useEffect(() => {
    measure();
  }, [measure, dataVersion]);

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
    <Screen title="Used storage" subtitle="Space this app uses on your phone">
      <SettingsGroup>
        <ListRow icon="route" title="Routes, activities and settings" subtitle={sizes ? bytes(sizes.db) : 'Measuring…'} />
        <ListRow icon="photo-library" title="Photos" subtitle={sizes ? bytes(sizes.photos) : 'Measuring…'} />
        <ListRow icon="map" title="Offline maps" subtitle={sizes ? `${bytes(sizes.maps)} in ${sizes.regions} area${sizes.regions === 1 ? '' : 's'}` : 'Measuring…'} />
      </SettingsGroup>
      <T v="titleMd">Backup</T>
      <T tone="muted">Everything is stored only on this phone. There is no account and no cloud copy, so keep a backup.</T>
      <View style={{ gap: spacing.sm }}>
        <Button label="Export backup" icon="file-download" kind="tonal" onPress={backup} />
        <Button label="Restore from backup" icon="restore" kind="outline" onPress={restore} />
      </View>
    </Screen>
  );
}
