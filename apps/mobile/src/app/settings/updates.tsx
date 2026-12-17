import { spacing } from '@tracking/ui-tokens';
import { Platform, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Button, Card, Notice, T, ToggleRow } from '../../components/ui';
import { appUpdate, currentApp } from '../../lib/appUpdate';
import { useApp } from '../../state/app';
import { useAppUpdate } from '../../state/useAppUpdate';

/** Settings, App updates: the automatic check and a button to check now. */
export default function UpdatesScreen() {
  const { settings, setSetting } = useApp();
  const u = useAppUpdate();
  const newer = u.info && u.decision.kind !== 'none' ? u.info.build : null;
  return (
    <Screen title="App updates" subtitle={`You have build ${currentApp.build}`}>
      <Card>
        <ToggleRow
          icon="system-update"
          title="Look for updates on its own"
          subtitle="When the app opens, at most every 6 hours. It only downloads a small file from GitHub."
          value={settings.updateCheck}
          onChange={(v) => void setSetting('updateCheck', v)}
        />
      </Card>
      {Platform.OS !== 'android' ? <Notice>In-app updates work on Android.</Notice> : null}
      <Button label={u.status === 'checking' ? 'Checking…' : 'Check for updates now'} icon="refresh" loading={u.status === 'checking'} onPress={() => void appUpdate.check(true)} />
      {newer ? (
        <View style={{ gap: spacing.sm }}>
          <Notice tone="info" icon="new-releases">{`Build ${newer} is ready.`}</Notice>
          <Button label="Show the update" kind="outline" onPress={() => void appUpdate.check(true)} />
        </View>
      ) : u.upToDate ? (
        <Notice icon="check-circle">You have the newest version.</Notice>
      ) : null}
      {u.error ? (
        <Notice tone="error" icon="error-outline">
          {u.error}
        </Notice>
      ) : null}
      <T v="bodySm" tone="muted">
        Updates install with Android's own installer. The first time, Android asks you to allow installs from Tracking App.
      </T>
    </Screen>
  );
}
