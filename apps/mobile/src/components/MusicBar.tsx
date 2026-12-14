import { radii, spacing } from '@tracking/ui-tokens';
import { router, useSegments } from 'expo-router';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { musicPlayer } from '../lib/music/player';
import { useApp } from '../state/app';
import { useMusic } from '../state/useMusic';
import { SeekBar } from './SeekBar';
import { Icon, IconButton, T } from './ui';

/** Title, artist, cover and time of what the music bar controls now. */
export function useNowPlaying() {
  const m = useMusic();
  if (m.source === 'internal') {
    const t = m.queue[m.index];
    return {
      title: t?.title ?? 'Music',
      artist: t?.artist ?? '',
      cover: null as string | null,
      position: m.position,
      duration: m.duration,
      canSeek: m.duration > 0,
      known: true,
    };
  }
  const e = m.external;
  if (e?.found) {
    const by = [e.artist, e.app].filter(Boolean).join(' · ');
    return {
      title: e.title || `Playing in ${e.app ?? 'another app'}`,
      artist: by,
      cover: e.artwork ?? null,
      position: (e.positionMs ?? 0) / 1000,
      duration: (e.durationMs ?? 0) / 1000,
      canSeek: Boolean(e.canSeek) && (e.durationMs ?? 0) > 0,
      known: true,
    };
  }
  return {
    title: e?.anyPlaying ? 'Music playing in another app' : 'Your music app',
    artist: e?.access === false ? 'Turn on notification access to see the song' : 'Nothing playing yet',
    cover: null,
    position: 0,
    duration: 0,
    canSeek: false,
    known: false,
  };
}

/**
 * Where the music bar shows on the current page: above the tabs, at the bottom of the page,
 * or nowhere. It shows once music is on and the bar is turned on in Settings; the music page
 * itself has the full player instead.
 */
export function useMusicBarPlace(): 'tabs' | 'page' | null {
  const m = useMusic();
  const { settings } = useApp();
  const segments = useSegments() as string[];
  const top = segments[0] ?? '';
  if (!settings.musicMiniPlayer || m.source === null || top === 'music' || top === 'onboarding') return null;
  return top === '(tabs)' ? 'tabs' : 'page';
}

/**
 * The music bar: on every page while music is on, above the tabs or at the bottom of the
 * page. It sits in the page layout rather than over it, so it never covers a button.
 */
export function MusicBar({ inTabs }: { inTabs: boolean }) {
  const m = useMusic();
  const { colors: c } = useApp();
  const insets = useSafeAreaInsets();
  const np = useNowPlaying();
  const where = useMusicBarPlace();
  if (where !== (inTabs ? 'tabs' : 'page')) return null;

  return (
    <View
      style={[
        st.bar,
        { backgroundColor: c.surfaceContainerLowest, borderTopColor: c.outlineVariant, paddingBottom: inTabs ? 0 : insets.bottom },
      ]}
    >
      <View style={st.row}>
        <Pressable
          onPress={() => router.push({ pathname: '/music', params: { view: m.source ?? 'internal' } })}
          accessibilityRole="button"
          accessibilityLabel={`Open music player, ${np.title}`}
          style={({ pressed }) => [st.main, pressed && { opacity: 0.7 }]}
        >
          <View style={[st.cover, { backgroundColor: c.primaryContainer }]}>
            {np.cover ? <Image source={{ uri: np.cover }} style={StyleSheet.absoluteFill} /> : <Icon name={m.source === 'external' ? 'cast-connected' : 'music-note'} size={22} color={c.onPrimaryContainer} />}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T v="titleMd" numberOfLines={1}>
              {np.title}
            </T>
            {np.artist ? (
              <T v="bodySm" tone="muted" numberOfLines={1}>
                {np.artist}
              </T>
            ) : null}
          </View>
        </Pressable>
        <IconButton icon="skip-previous" label="Previous song" size={36} onPress={() => musicPlayer.previous()} style={st.flat} />
        <IconButton icon={m.playing ? 'pause' : 'play-arrow'} label={m.playing ? 'Pause' : 'Play'} size={40} filled onPress={() => musicPlayer.toggle()} />
        <IconButton icon="skip-next" label="Next song" size={36} onPress={() => musicPlayer.next()} style={st.flat} />
        <IconButton icon="close" label="Stop music and hide the bar" size={32} onPress={() => musicPlayer.stop()} style={st.flat} color={c.onSurfaceVariant} />
      </View>
      {np.duration > 0 ? (
        <View style={{ paddingHorizontal: spacing.md }}>
          <SeekBar thin value={np.position} max={np.duration} disabled={!np.canSeek} onSeek={(s) => musicPlayer.seek(s)} />
        </View>
      ) : (
        <View style={{ height: spacing.xs }} />
      )}
    </View>
  );
}

const st = StyleSheet.create({
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cover: { width: 40, height: 40, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  flat: { backgroundColor: 'transparent', borderWidth: 0 },
});
