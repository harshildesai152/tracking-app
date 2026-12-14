import { spacing } from '@tracking/ui-tokens';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { Screen } from '../../components/Screen';
import { LinkRow, SettingsGroup } from '../../components/SettingsGroup';
import { Button, ListRow, Segmented, ToggleRow } from '../../components/ui';
import { musicStorageBytes } from '../../lib/music/library';
import { externalSupported, musicPlayer } from '../../lib/music/player';
import { useApp } from '../../state/app';

const size = (b: number) => (b < 1024 * 1024 ? `${Math.max(0, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

export default function MusicSettingsScreen() {
  const { settings, setSetting, repos } = useApp();
  const [count, setCount] = useState(0);
  const [bytes, setBytes] = useState(0);
  const [access, setAccess] = useState(() => musicPlayer.externalAccess());

  useFocusEffect(
    useCallback(() => {
      void repos.music.list().then((l) => setCount(l.length));
      void musicStorageBytes().then(setBytes);
      setAccess(musicPlayer.externalAccess());
    }, [repos]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => st === 'active' && setAccess(musicPlayer.externalAccess()));
    return () => sub.remove();
  }, []);

  return (
    <Screen title="Music player" subtitle="Your songs stay on this phone">
      <SettingsGroup title="Music bar">
        <ToggleRow
          icon="queue-music"
          title="Show the music bar on every page"
          subtitle="Play, pause, skip and the time line, while music is on"
          value={settings.musicMiniPlayer}
          onChange={(v) => void setSetting('musicMiniPlayer', v)}
        />
      </SettingsGroup>

      <SettingsGroup title="When you open music" note="Ask each time shows the question with Remember my choice; picking that sets this for you.">
        <View style={{ padding: spacing.md }}>
          <Segmented
            options={[
              { key: 'ask', label: 'Ask' },
              { key: 'internal', label: 'This app' },
              { key: 'external', label: 'Music app' },
            ]}
            value={settings.musicMode}
            onChange={(k) => void setSetting('musicMode', k)}
          />
        </View>
      </SettingsGroup>

      <SettingsGroup title="Songs saved in the app">
        <LinkRow icon="library-music" title="Manage songs" subtitle={`${count} ${count === 1 ? 'song' : 'songs'} • ${size(bytes)}`} href="/music?view=internal" />
      </SettingsGroup>

      <SettingsGroup
        title="Other music apps"
        note="With notification access, the bar shows the song playing in Spotify, YouTube Music or another player and can seek. Notifications are not read."
      >
        {externalSupported ? (
          <>
            <ListRow icon={access ? 'check-circle' : 'notifications-off'} title={access ? 'Notification access is on' : 'Notification access is off'} subtitle={access ? 'The song and its time show in the bar' : 'Play, pause, next and previous still work'} />
            <View style={{ padding: spacing.md, gap: spacing.sm }}>
              <Button label={access ? 'Change notification access' : 'Turn on notification access'} kind={access ? 'outline' : 'primary'} icon="notifications-active" onPress={() => musicPlayer.openAccessSettings()} />
              {!access ? <Button label="Switch is grey? Open App info" kind="ghost" compact icon="open-in-new" onPress={() => musicPlayer.openAppSettings()} /> : null}
            </View>
          </>
        ) : (
          <ListRow icon="info-outline" title="Works in the Android app" subtitle="Version 0.2.27 or later" />
        )}
      </SettingsGroup>
    </Screen>
  );
}
