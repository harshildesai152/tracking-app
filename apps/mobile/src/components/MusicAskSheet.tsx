import { spacing } from '@tracking/ui-tokens';
import { useState } from 'react';
import { View } from 'react-native';
import { goToMusic } from '../lib/music/open';
import { musicPlayer } from '../lib/music/player';
import { useApp } from '../state/app';
import { useMusic } from '../state/useMusic';
import { Sheet } from './Sheet';
import { ListRow, ToggleRow } from './ui';

/** "Play inside app or control another player?", with "Remember my choice" saved to Settings. */
export function MusicAskSheet() {
  const { askOpen } = useMusic();
  const { setSetting } = useApp();
  const [remember, setRemember] = useState(false);
  const close = () => musicPlayer.ask(false);
  const choose = (choice: 'internal' | 'external') => {
    if (remember) void setSetting('musicMode', choice);
    close();
    setRemember(false);
    goToMusic(choice);
  };
  return (
    <Sheet open={askOpen} onClose={close} title="Play inside the app or control another player?" doneLabel="Not now">
      <View style={{ gap: spacing.xs }}>
        <ListRow icon="library-music" title="Play songs saved in this app" subtitle="Works offline, with a list you set" onPress={() => choose('internal')} />
        <ListRow icon="cast-connected" title="Control my music app" subtitle="Spotify, YouTube Music or any player that is playing" onPress={() => choose('external')} />
      </View>
      <ToggleRow icon="bookmark-border" title="Remember my choice" subtitle="You can change it in Settings, Music player" value={remember} onChange={setRemember} />
    </Sheet>
  );
}
