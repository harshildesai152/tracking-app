import { nextIndex } from '@tracking/core';
import type { MusicTrack } from '@tracking/db';
import { createAudioPlaylist, setAudioModeAsync, type AudioPlaylist, type AudioPlaylistStatus } from 'expo-audio';
import { AppState, Platform } from 'react-native';
import { RecordingNotification, type ExternalNowPlaying } from '../../../modules/recording-notification';

export type MusicSource = 'internal' | 'external';

export interface MusicState {
  /** What the music bar controls now; null while no music has been started. */
  source: MusicSource | null;
  /** Songs saved in the app, in the order they play. */
  queue: MusicTrack[];
  index: number;
  playing: boolean;
  /** Seconds into the song and its length, for songs in the app. */
  position: number;
  duration: number;
  /** The other music app, when the bar controls one. */
  external: ExternalNowPlaying | null;
  /** The "Play inside app or control another player?" question is showing. */
  askOpen: boolean;
  error: string | null;
}

type Listener = () => void;

/** Short names for music apps whose name Android doesn't share. */
const KNOWN_APPS: Record<string, string> = {
  'com.spotify.music': 'Spotify',
  'com.google.android.apps.youtube.music': 'YouTube Music',
  'com.google.android.youtube': 'YouTube',
  'com.amazon.mp3': 'Amazon Music',
  'com.apple.android.music': 'Apple Music',
  'com.jio.media.jiobeats': 'JioSaavn',
  'com.gaana': 'Gaana',
  'com.soundcloud.android': 'SoundCloud',
  'deezer.android.app': 'Deezer',
  'com.wynk.music': 'Wynk Music',
};

/** Whether this build can see and control other music apps (Android 0.2.27 and later). */
export const externalSupported = Platform.OS === 'android' && typeof RecordingNotification?.musicNowPlaying === 'function';

/**
 * The music player. Songs saved in the app play through an expo-audio playlist, which keeps
 * playing in the background with controls on the lock screen. Another music app is shown and
 * controlled through the app's own Android module. Nothing here runs until music is started.
 */
class MusicPlayer {
  snapshot: MusicState = {
    source: null,
    queue: [],
    index: -1,
    playing: false,
    position: 0,
    duration: 0,
    external: null,
    askOpen: false,
    error: null,
  };
  private listeners = new Set<Listener>();
  private playlist: AudioPlaylist | null = null;
  private subs: Array<{ remove(): void }> = [];
  private poll: ReturnType<typeof setInterval> | null = null;
  private watchExternal = false;
  private externalSeen = 0;
  private durationSink: ((id: string, seconds: number) => void) | null = null;

  constructor() {
    AppState.addEventListener('change', () => this.updatePolling());
  }

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  private set(patch: Partial<MusicState>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const l of this.listeners) l();
  }

  /** Saves the length of a song the first time it is played. */
  setDurationSink(fn: ((id: string, seconds: number) => void) | null) {
    this.durationSink = fn;
  }

  /**
   * With "Other music app" chosen and remembered, the bar shows by itself when another app plays.
   */
  configure(opts: { mode: 'ask' | 'internal' | 'external' }) {
    this.watchExternal = opts.mode === 'external' && externalSupported;
    this.updatePolling();
  }

  ask(open = true) {
    this.set({ askOpen: open });
  }

  // Songs in the app

  /** Plays songs saved in the app, starting at `index`. */
  async playSongs(tracks: MusicTrack[], index: number) {
    if (!tracks.length) return;
    const start = Math.min(Math.max(index, 0), tracks.length - 1);
    try {
      // Takes over from other music apps, which pause; turn-by-turn voice lowers the music briefly.
      await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMixPersistent' });
    } catch {
      // Plays with the phone's default sound settings.
    }
    this.releasePlaylist();
    const p = createAudioPlaylist({ sources: tracks.map((t) => ({ uri: t.filePath, name: t.title })), updateInterval: 500, loop: 'none' });
    this.playlist = p;
    this.subs.push(p.addListener('playlistStatusUpdate', (st) => this.onStatus(st)));
    this.subs.push(
      p.addListener('trackChanged', ({ currentIndex }) => {
        this.set({ index: currentIndex, position: 0 });
        this.updateLockScreen();
      }),
    );
    if (start > 0) p.skipTo(start);
    p.play();
    this.set({ source: 'internal', queue: tracks, index: start, playing: true, position: 0, duration: tracks[start]?.durationS ?? 0, error: null });
    try {
      p.setActiveForLockScreen(true, this.metadata(), { showNextTrack: true, showPreviousTrack: true, showSeekBackward: false, showSeekForward: false });
    } catch {
      // Older phones play without lock screen controls.
    }
    this.updatePolling();
  }

  private metadata() {
    const t = this.snapshot.queue[this.snapshot.index];
    return { title: t?.title ?? 'Music', artist: t?.artist || undefined, albumTitle: 'Tracking App' };
  }

  private updateLockScreen() {
    try {
      this.playlist?.updateLockScreenMetadata(this.metadata());
    } catch {
      // Nothing to update.
    }
  }

  private onStatus(st: AudioPlaylistStatus) {
    const track = this.snapshot.queue[st.currentIndex];
    if (track && !track.durationS && st.duration > 0) {
      this.durationSink?.(track.id, st.duration);
      track.durationS = st.duration;
    }
    this.set({
      index: st.currentIndex,
      playing: st.playing,
      position: st.currentTime,
      duration: st.duration > 0 ? st.duration : (track?.durationS ?? 0),
    });
  }

  private releasePlaylist() {
    for (const s of this.subs) s.remove();
    this.subs = [];
    const p = this.playlist;
    this.playlist = null;
    if (!p) return;
    try {
      p.pause();
      p.clearLockScreenControls();
      p.release();
    } catch {
      // Already released.
    }
  }

  /** Updates the queue after songs were renamed, moved or deleted, keeping the song that plays. */
  async songsChanged(tracks: MusicTrack[]) {
    const s = this.snapshot;
    if (s.source !== 'internal' || !this.playlist) return;
    const current = s.queue[s.index];
    const still = current ? tracks.findIndex((t) => t.id === current.id) : -1;
    if (still < 0) {
      // The playing song was deleted.
      this.stop();
      return;
    }
    const sameOrder = tracks.length === s.queue.length && tracks.every((t, i) => t.id === s.queue[i]?.id);
    if (sameOrder) {
      this.set({ queue: tracks });
      this.updateLockScreen();
      return;
    }
    const pos = s.position;
    const wasPlaying = s.playing;
    await this.playSongs(tracks, still);
    if (pos > 1) await this.playlist?.seekTo(pos).catch(() => {});
    if (!wasPlaying) this.playlist?.pause();
  }

  // Another music app

  /** Shows and controls the music playing in another app. */
  useExternal() {
    if (this.snapshot.source === 'internal') this.playlist?.pause();
    this.set({ source: 'external', error: externalSupported ? null : 'Controlling other music apps works on Android.' });
    this.refreshExternal();
    this.updatePolling();
  }

  refreshExternal() {
    if (!externalSupported) return;
    try {
      const np = RecordingNotification?.musicNowPlaying?.() ?? null;
      if (np?.packageName && (!np.app || np.app === np.packageName)) np.app = KNOWN_APPS[np.packageName] ?? np.app;
      const patch: Partial<MusicState> = { external: np };
      // With "Other music app" remembered, the bar appears when another app starts playing.
      // Without notification access only "something is playing" is known, and a spoken voice cue can look the same,
      // so that case waits until music has been playing for three checks in a row.
      const heard = np ? (np.found ? Boolean(np.playing) : Boolean(np.anyPlaying)) : false;
      this.externalSeen = heard ? this.externalSeen + 1 : 0;
      if (this.watchExternal && this.snapshot.source === null && np && heard && (np.found || this.externalSeen >= 3)) patch.source = 'external';
      if (this.snapshot.source === 'external' || patch.source === 'external') patch.playing = np?.found ? Boolean(np.playing) : Boolean(np?.anyPlaying);
      this.set(patch);
    } catch {
      // The phone refused; leave the last known state.
    }
  }

  private externalCommand(cmd: 'play' | 'pause' | 'toggle' | 'next' | 'previous' | 'seek', ms = 0) {
    const ok = RecordingNotification?.musicCommand?.(cmd, ms) ?? false;
    if (!ok) this.set({ error: 'No music app answered. Start a song in your music app first.' });
    else if (this.snapshot.error) this.set({ error: null });
    setTimeout(() => this.refreshExternal(), 350);
    setTimeout(() => this.refreshExternal(), 1200);
  }

  private updatePolling() {
    const active = AppState.currentState === 'active';
    const want = active && externalSupported && (this.snapshot.source === 'external' || (this.watchExternal && this.snapshot.source === null));
    if (want && !this.poll) {
      const every = this.snapshot.source === 'external' ? 1000 : 3000;
      this.poll = setInterval(() => this.refreshExternal(), every);
      this.refreshExternal();
    } else if (!want && this.poll) {
      clearInterval(this.poll);
      this.poll = null;
    }
  }

  // Buttons on the bar and the player page

  play() {
    const s = this.snapshot;
    if (s.source === 'external') return this.externalCommand('play');
    const p = this.playlist;
    if (!p) return;
    // At the end of the last song, Play starts the list again.
    if (s.index === s.queue.length - 1 && s.duration > 0 && s.position >= s.duration - 0.5) {
      p.skipTo(0);
    }
    p.play();
    this.set({ playing: true });
  }

  pause() {
    if (this.snapshot.source === 'external') return this.externalCommand('pause');
    this.playlist?.pause();
    this.set({ playing: false });
  }

  toggle() {
    const s = this.snapshot;
    if (s.source === 'external') {
      // Without notification access the app can't tell what plays, so it sends play/pause.
      if (!s.external?.found) return this.externalCommand('toggle');
      return s.playing ? this.pause() : this.play();
    }
    return s.playing ? this.pause() : this.play();
  }

  next() {
    const s = this.snapshot;
    if (s.source === 'external') return this.externalCommand('next');
    const p = this.playlist;
    if (!p || !s.queue.length) return;
    const n = nextIndex(s.index, s.queue.length);
    p.skipTo(n);
    if (!s.playing) p.play();
    this.set({ index: n, position: 0, playing: true });
  }

  previous() {
    const s = this.snapshot;
    if (s.source === 'external') return this.externalCommand('previous');
    const p = this.playlist;
    if (!p || !s.queue.length) return;
    // Like other players: back to the start of the song first, then to the song before.
    if (s.position > 3) {
      void p.seekTo(0);
      this.set({ position: 0 });
      return;
    }
    const n = s.index > 0 ? s.index - 1 : s.queue.length - 1;
    p.skipTo(n);
    this.set({ index: n, position: 0 });
  }

  seek(seconds: number) {
    const s = this.snapshot;
    if (s.source === 'external') {
      if (s.external?.canSeek) {
        this.set({ external: s.external ? { ...s.external, positionMs: seconds * 1000 } : null });
        this.externalCommand('seek', seconds * 1000);
      }
      return;
    }
    void this.playlist?.seekTo(seconds);
    this.set({ position: seconds });
  }

  playAt(index: number) {
    const s = this.snapshot;
    if (s.source === 'internal' && this.playlist && index >= 0 && index < s.queue.length) {
      this.playlist.skipTo(index);
      this.playlist.play();
      this.set({ index, position: 0, playing: true });
    }
  }

  /** Stops the music and hides the bar. Another app's music is paused, not closed. */
  stop() {
    if (this.snapshot.source === 'external' && this.snapshot.playing) RecordingNotification?.musicCommand?.('pause', 0);
    this.releasePlaylist();
    this.set({ source: null, queue: [], index: -1, playing: false, position: 0, duration: 0, error: null });
    this.updatePolling();
  }

  // Android settings

  externalAccess(): boolean {
    try {
      return RecordingNotification?.musicAccess?.() ?? false;
    } catch {
      return false;
    }
  }

  openAccessSettings(): boolean {
    return RecordingNotification?.openMusicAccessSettings?.() ?? false;
  }

  openAppSettings(): boolean {
    return RecordingNotification?.openAppSettings?.() ?? false;
  }

  openPlayerApp(): boolean {
    return RecordingNotification?.openMusicPlayer?.() ?? false;
  }
}

export const musicPlayer = new MusicPlayer();
