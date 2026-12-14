import { router } from 'expo-router';
import { musicPlayer } from './player';

/**
 * Opens music from a menu. With "Ask each time" it first asks whether to play songs saved in
 * the app or control another music app; otherwise it goes straight to the remembered choice.
 */
export function openMusic(mode: 'ask' | 'internal' | 'external') {
  if (mode === 'ask') {
    musicPlayer.ask(true);
    return;
  }
  goToMusic(mode);
}

export function goToMusic(choice: 'internal' | 'external') {
  if (choice === 'external') musicPlayer.useExternal();
  router.push({ pathname: '/music', params: { view: choice } });
}
