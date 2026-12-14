import { useSyncExternalStore } from 'react';
import { musicPlayer, type MusicState } from '../lib/music/player';

export function useMusic(): MusicState {
  return useSyncExternalStore(musicPlayer.subscribe, () => musicPlayer.snapshot);
}
