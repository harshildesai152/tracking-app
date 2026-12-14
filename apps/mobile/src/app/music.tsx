import { songTime } from '@tracking/core';
import type { MusicTrack } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, Image, StyleSheet, View } from 'react-native';
import { ActionMenu } from '../components/ActionMenu';
import { useNowPlaying } from '../components/MusicBar';
import { Screen } from '../components/Screen';
import { SeekBar } from '../components/SeekBar';
import { Sheet } from '../components/Sheet';
import { Button, Card, Empty, Field, Icon, IconButton, ListRow, Notice, SectionTitle, Segmented, T } from '../components/ui';
import { addSongFromLink, addSongsFromPhone, deleteSong } from '../lib/music/library';
import { externalSupported, musicPlayer } from '../lib/music/player';
import { useApp } from '../state/app';
import { useMusic } from '../state/useMusic';

type View_ = 'internal' | 'external';

export default function MusicScreen() {
  const params = useLocalSearchParams<{ view?: string }>();
  const { repos } = useApp();
  const m = useMusic();
  const [view, setView] = useState<View_>(params.view === 'external' || (!params.view && m.source === 'external') ? 'external' : 'internal');
  const [songs, setSongs] = useState<MusicTrack[]>([]);
  const [busy, setBusy] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [rename, setRename] = useState<{ id: string; title: string; artist: string } | null>(null);

  const load = useCallback(async () => {
    const list = await repos.music.list();
    setSongs(list);
    return list;
  }, [repos]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const changed = async () => {
    const list = await load();
    await musicPlayer.songsChanged(list);
  };

  const addFromPhone = async () => {
    setBusy(true);
    try {
      const n = await addSongsFromPhone(repos.music);
      await changed();
      if (n === 0) return;
    } catch (e) {
      Alert.alert("Couldn't add the songs", (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = (t: MusicTrack) =>
    Alert.alert('Delete this song?', `${t.title} is removed from the app and its file is deleted from this phone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void deleteSong(repos.music, t.id).then(changed),
      },
    ]);

  const pick = (k: View_) => {
    setView(k);
    if (k === 'external') musicPlayer.useExternal();
  };

  return (
    <Screen
      title="Music"
      subtitle={view === 'internal' ? `${songs.length} ${songs.length === 1 ? 'song' : 'songs'} saved in the app` : 'Your music app'}
      right={<IconButton icon="settings" label="Music player settings" onPress={() => router.push('/settings/music')} />}
    >
      <Segmented
        options={[
          { key: 'internal', label: 'In this app', icon: 'library-music' },
          { key: 'external', label: 'Other music app', icon: 'cast-connected' },
        ]}
        value={view}
        onChange={pick}
      />

      {view === 'internal' ? (
        <>
          {m.source === 'internal' ? <NowPlaying /> : null}
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Button label="Add from phone" icon="file-upload" kind="tonal" style={{ flex: 1 }} loading={busy} onPress={() => void addFromPhone()} />
            <Button label="Add from a link" icon="link" kind="tonal" style={{ flex: 1 }} onPress={() => setLinkOpen(true)} />
          </View>
          {songs.length === 0 ? (
            <Empty
              icon="library-music"
              title="No songs yet"
              body="Add audio files from your phone, or paste a link that opens an audio file. Songs are kept in the app and play offline."
            />
          ) : (
            <View>
              <SectionTitle>Your songs</SectionTitle>
              {songs.map((t, i) => {
                const current = m.source === 'internal' && m.queue[m.index]?.id === t.id;
                return (
                  <ListRow
                    key={t.id}
                    leading={<SongIcon current={current} playing={current && m.playing} />}
                    title={t.title}
                    subtitle={[t.artist, t.durationS ? songTime(t.durationS) : ''].filter(Boolean).join(' · ') || undefined}
                    onPress={() => (current ? musicPlayer.toggle() : void musicPlayer.playSongs(songs, i))}
                    right={
                      <ActionMenu
                        size={36}
                        title={t.title}
                        label={`More for ${t.title}`}
                        actions={[
                          { key: 'play', label: 'Play from here', icon: 'play-arrow', onPress: () => void musicPlayer.playSongs(songs, i) },
                          i > 0 && { key: 'up', label: 'Move up', icon: 'arrow-upward', onPress: () => void repos.music.move(t.id, -1).then(changed) },
                          i < songs.length - 1 && { key: 'down', label: 'Move down', icon: 'arrow-downward', onPress: () => void repos.music.move(t.id, 1).then(changed) },
                          { key: 'rename', label: 'Rename', icon: 'edit', onPress: () => setRename({ id: t.id, title: t.title, artist: t.artist }) },
                          { key: 'delete', label: 'Delete', icon: 'delete-outline', danger: true, onPress: () => remove(t) },
                        ]}
                      />
                    }
                  />
                );
              })}
            </View>
          )}
          <T v="bodySm" tone="muted">
            Songs from Spotify, YouTube and other streaming apps can't be saved here. Choose Other music app to control them instead.
          </T>
        </>
      ) : (
        <ExternalPanel />
      )}

      <LinkSheet open={linkOpen} onClose={() => setLinkOpen(false)} onAdded={() => void changed()} />
      <Sheet open={rename !== null} onClose={() => setRename(null)} title="Rename song" doneLabel="Cancel">
        {rename ? (
          <>
            <Field label="Title" value={rename.title} onChangeText={(v) => setRename({ ...rename, title: v })} />
            <Field label="Artist" value={rename.artist} onChangeText={(v) => setRename({ ...rename, artist: v })} placeholder="Optional" />
            <Button
              label="Save"
              disabled={!rename.title.trim()}
              onPress={() => {
                const r = rename;
                setRename(null);
                void repos.music.rename(r.id, r.title.trim(), r.artist.trim()).then(changed);
              }}
            />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

function SongIcon({ current, playing }: { current: boolean; playing: boolean }) {
  const { colors: c } = useApp();
  return (
    <View style={[st.songIcon, { backgroundColor: current ? c.primaryContainer : c.surfaceContainer }]}>
      <Icon name={current ? (playing ? 'graphic-eq' : 'pause') : 'music-note'} size={20} color={current ? c.onPrimaryContainer : c.primary} />
    </View>
  );
}

/** The big player: cover, song, time line and buttons. */
function NowPlaying() {
  const m = useMusic();
  const np = useNowPlaying();
  const { colors: c } = useApp();
  return (
    <Card style={{ gap: spacing.md, padding: spacing.lg }}>
      <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
        <View style={[st.bigCover, { backgroundColor: c.primaryContainer }]}>
          {np.cover ? <Image source={{ uri: np.cover }} style={StyleSheet.absoluteFill} /> : <Icon name={m.source === 'external' ? 'cast-connected' : 'music-note'} size={34} color={c.onPrimaryContainer} />}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="titleLg" numberOfLines={2}>
            {np.title}
          </T>
          {np.artist ? (
            <T v="bodyMd" tone="muted" numberOfLines={2}>
              {np.artist}
            </T>
          ) : null}
        </View>
      </View>
      {np.duration > 0 ? (
        <View>
          <SeekBar value={np.position} max={np.duration} disabled={!np.canSeek} onSeek={(s) => musicPlayer.seek(s)} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T v="monoSm" tone="muted">
              {songTime(np.position)}
            </T>
            <T v="monoSm" tone="muted">
              {songTime(np.duration)}
            </T>
          </View>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.lg }}>
        <IconButton icon="skip-previous" label="Previous song" size={48} onPress={() => musicPlayer.previous()} />
        <IconButton icon={m.playing ? 'pause' : 'play-arrow'} label={m.playing ? 'Pause' : 'Play'} size={64} filled onPress={() => musicPlayer.toggle()} />
        <IconButton icon="skip-next" label="Next song" size={48} onPress={() => musicPlayer.next()} />
      </View>
      {m.error ? <Notice tone="warning">{m.error}</Notice> : null}
    </Card>
  );
}

/** Another music app: what it plays and its buttons, after notification access is on. */
function ExternalPanel() {
  const m = useMusic();
  const [access, setAccess] = useState(() => musicPlayer.externalAccess());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        setAccess(musicPlayer.externalAccess());
        musicPlayer.refreshExternal();
      }
    });
    return () => sub.remove();
  }, []);

  if (!externalSupported) {
    return <Notice icon="info-outline">Controlling another music app needs the Android app, version 0.2.27 or later.</Notice>;
  }
  const app = m.external?.app;
  return (
    <>
      {!access ? (
        <Card style={{ gap: spacing.sm }}>
          <T v="titleMd">See and control the song in your music app</T>
          <T v="bodyMd" tone="muted">
            Android asks you to turn on notification access for Tracking App music controls. The app uses it only to read which song is
            playing and to press play, pause, next and seek. It doesn't read your notifications.
          </T>
          <Button
            label="Turn on notification access"
            icon="notifications-active"
            onPress={() => {
              if (!musicPlayer.openAccessSettings()) Alert.alert('Settings not found', 'Open Settings, Notifications, Notification access on your phone.');
            }}
          />
          <T v="bodySm" tone="muted">
            If the switch is grey (Restricted setting), open App info, tap the three dots at the top, choose Allow restricted settings, then try
            again.
          </T>
          <Button label="Open App info" icon="open-in-new" kind="outline" compact onPress={() => musicPlayer.openAppSettings()} />
          <T v="bodySm" tone="muted">
            Until then, the buttons below still work as play, pause, next and previous, like a headset's buttons.
          </T>
        </Card>
      ) : null}
      <NowPlaying />
      {access && !m.external?.found ? (
        <Notice icon="info-outline">Nothing is playing in another app. Start a song in Spotify, YouTube Music or another player, and it shows here.</Notice>
      ) : null}
      {access && m.external?.found ? (
        <Button label={`Open ${app ?? 'the music app'}`} icon="open-in-new" kind="outline" onPress={() => musicPlayer.openPlayerApp()} />
      ) : null}
    </>
  );
}

/** Paste a link that opens an audio file, and the app downloads and keeps it. */
function LinkSheet({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: () => void }) {
  const { repos } = useApp();
  const [link, setLink] = useState('');
  const [share, setShare] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setError(null);
    setShare(0);
    try {
      await addSongFromLink(repos.music, link, setShare);
      setLink('');
      onAdded();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setShare(null);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Add a song from a link" doneLabel="Cancel">
      <T v="bodyMd" tone="muted">
        Paste a link that opens an audio file itself, such as one ending in .mp3, .m4a or .ogg. Links to YouTube, Spotify or other streaming
        pages can't be saved.
      </T>
      <Field
        label="Link to the audio file"
        value={link}
        onChangeText={setLink}
        placeholder="https://"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button
        label={share !== null ? (share > 0 ? `Downloading ${Math.round(share * 100)}%` : 'Downloading') : 'Download and save'}
        icon="download"
        loading={share !== null && share === 0}
        disabled={!link.trim() || share !== null}
        onPress={() => void save()}
      />
    </Sheet>
  );
}

const st = StyleSheet.create({
  songIcon: { width: 40, height: 40, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  bigCover: { width: 84, height: 84, borderRadius: radii.lg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
