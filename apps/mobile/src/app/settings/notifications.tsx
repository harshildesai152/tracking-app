import { router } from 'expo-router';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { ListRow, ToggleRow } from '../../components/ui';
import { useApp } from '../../state/app';

export default function NotificationsScreen() {
  const { settings, setSetting } = useApp();
  return (
    <Screen title="Notifications and alerts">
      <SettingsGroup title="While you navigate">
        <ToggleRow icon="record-voice-over" title="Spoken directions" subtitle="Turns and warnings read out loud" value={settings.voiceEnabled} onChange={(v) => setSetting('voiceEnabled', v)} />
        <ListRow icon="tune" title="Voice, volume and timing" onPress={() => router.push('/settings/voice')} />
        <ToggleRow icon="vibration" title="Vibrate at turns" value={settings.hapticTurns} onChange={(v) => setSetting('hapticTurns', v)} />
        <ToggleRow icon="alt-route" title="Find a new route when off course" subtitle="Needs a connection and your routing key" value={settings.rerouteEnabled} onChange={(v) => setSetting('rerouteEnabled', v)} />
      </SettingsGroup>
      <SettingsGroup
        title="While you record"
        note="This app has no account, so it never sends emails or push messages. While a recording runs, your phone shows a notification so GPS can keep working with the screen off."
      >
        <ToggleRow icon="light-mode" title="Keep the screen on" value={settings.keepScreenOn} onChange={(v) => setSetting('keepScreenOn', v)} />
      </SettingsGroup>
    </Screen>
  );
}
