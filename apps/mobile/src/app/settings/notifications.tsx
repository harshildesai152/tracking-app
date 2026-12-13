import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Platform } from 'react-native';
import { RecordingNotification } from '../../../modules/recording-notification';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { ListRow, ToggleRow } from '../../components/ui';
import { useApp } from '../../state/app';

export default function NotificationsScreen() {
  const { settings, setSetting } = useApp();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [live, setLive] = useState<'unsupported' | 'allowed' | 'off' | 'shown' | null>(null);
  useFocusEffect(
    useCallback(() => {
      try {
        setEnabled(RecordingNotification?.areEnabled() ?? null);
        setLive(RecordingNotification?.liveUpdateStatus() ?? null);
      } catch {
        setEnabled(null);
      }
    }, []),
  );
  return (
    <Screen title="Notifications and alerts">
      <SettingsGroup title="While you navigate">
        <ToggleRow icon="record-voice-over" title="Spoken directions" subtitle="Turns and warnings read out loud" value={settings.voiceEnabled} onChange={(v) => setSetting('voiceEnabled', v)} />
        <ListRow icon="tune" title="Voice, volume and timing" onPress={() => router.push('/settings/voice')} />
        <ToggleRow icon="vibration" title="Vibrate at turns" value={settings.hapticTurns} onChange={(v) => setSetting('hapticTurns', v)} />
        <ToggleRow icon="alt-route" title="Find a new route when off course" subtitle="Needs a connection" value={settings.rerouteEnabled} onChange={(v) => setSetting('rerouteEnabled', v)} />
      </SettingsGroup>
      <SettingsGroup
        title="While you record"
        note="This app has no account, so it never sends emails or push messages. While a recording runs, a notification shows the time, distance and climb, with Pause or Resume and Open app. On Android 16 and later it can also show as a live update next to the clock."
      >
        {Platform.OS === 'android' && enabled !== null ? (
          <ListRow
            icon="notifications-active"
            title="Recording notification"
            subtitle={enabled ? 'On' : 'Off for this app. Tap to turn notifications on in your phone settings.'}
            onPress={() => void Linking.openSettings()}
          />
        ) : null}
        {Platform.OS === 'android' && live !== null && live !== 'unsupported' ? (
          <ListRow
            icon="timer"
            title="Live update in the status bar"
            subtitle={live === 'off' ? 'Off. Tap to allow live updates for this app.' : live === 'shown' ? 'On and showing now next to the clock.' : 'On. The time shows next to the clock while you record.'}
            onPress={() => RecordingNotification?.openLiveUpdateSettings()}
          />
        ) : null}
        <ToggleRow icon="light-mode" title="Keep the screen on" value={settings.keepScreenOn} onChange={(v) => setSetting('keepScreenOn', v)} />
      </SettingsGroup>
    </Screen>
  );
}
