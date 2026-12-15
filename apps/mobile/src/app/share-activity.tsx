import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StaticMapImageManager } from '@maplibre/maplibre-react-native';
import { bboxOf, caloriesBurned, trimPrivacyZone, type LatLng } from '@tracking/core';
import type { Activity } from '@tracking/db';
import { MAP_ATTRIBUTION, MAP_STYLES } from '@tracking/providers';
import { radii, spacing } from '@tracking/ui-tokens';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, Alert, PixelRatio, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { RecordingNotification } from '../../modules/recording-notification';
import { Screen } from '../components/Screen';
import { BRAND, CARD_STYLES, Checker, LINE_COLOURS, ShareCard, SOLID_CARDS, splitValue, type CardData, type CardStat, type CardStyle } from '../components/ShareCards';
import { Sheet, SheetRow } from '../components/Sheet';
import { Chip, Empty, Icon, T, ToggleRow, type IconName } from '../components/ui';
import { useFormat } from '../lib/format';
import { SPORT_INFO, usesSpeed } from '../lib/sports';
import { useApp } from '../state/app';

const STAT_CHOICES = [
  { key: 'distance', label: 'Distance' },
  { key: 'time', label: 'Time' },
  { key: 'speed', label: 'Speed or pace' },
  { key: 'climb', label: 'Climb' },
  { key: 'steps', label: 'Steps' },
  { key: 'calories', label: 'Calories' },
];

function shortTime(ms: number): { value: string; unit: string } {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 60) return { value: String(min), unit: 'min' };
  return { value: `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`, unit: 'h' };
}

/** A style JSON with the track drawn on top, for a still picture of the map. */
async function mapPicture(lines: LatLng[][], styleUrl: string, color: string): Promise<string | null> {
  const pts = lines.flat();
  const b = pts.length > 1 ? bboxOf(pts) : null;
  if (!b) return null;
  const res = await fetch(styleUrl);
  if (!res.ok) return null;
  const style = (await res.json()) as { sources: Record<string, unknown>; layers: unknown[] };
  style.sources['share-track'] = {
    type: 'geojson',
    data: { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: lines.filter((l) => l.length > 1).map((l) => l.map((p) => [p.lon, p.lat])) } },
  };
  style.layers.push(
    { id: 'share-track-casing', type: 'line', source: 'share-track', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#FFFFFF', 'line-width': 9 } },
    { id: 'share-track', type: 'line', source: 'share-track', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': color, 'line-width': 5 } },
  );
  // A little room around the track, so it doesn't touch the edges.
  const dx = Math.max((b.east - b.west) * 0.15, 0.002);
  const dy = Math.max((b.north - b.south) * 0.15, 0.002);
  return StaticMapImageManager.createImage({
    mapStyle: style,
    bounds: [b.west - dx, b.south - dy, b.east + dx, b.north + dy],
    width: 640,
    height: 440,
    output: 'file',
    logo: false,
  });
}

function Action({ label, icon, community, colour, onPress, busy }: { label: string; icon: string; community?: boolean; colour?: string; onPress: () => void; busy?: boolean }) {
  const { colors: c } = useApp();
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ alignItems: 'center', gap: 4, width: 62, opacity: pressed || busy ? 0.6 : 1 })}>
      <View style={{ width: 52, height: 52, borderRadius: radii.lg, backgroundColor: colour ?? c.surfaceContainerHigh, alignItems: 'center', justifyContent: 'center' }}>
        {busy ? (
          <ActivityIndicator color={colour ? '#FFFFFF' : c.primary} />
        ) : community ? (
          <MaterialCommunityIcons name={icon as 'instagram'} size={28} color="#FFFFFF" />
        ) : (
          <Icon name={icon as IconName} size={24} color={c.onSurface} />
        )}
      </View>
      <T v="labelSm" numberOfLines={1}>
        {label}
      </T>
    </Pressable>
  );
}

export default function ShareActivityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repos, settings, setSetting, colors: c } = useApp();
  const f = useFormat();
  const { width: screenW } = useWindowDimensions();
  const [a, setA] = useState<Activity | null | undefined>(undefined);
  const [lines, setLines] = useState<LatLng[][]>([]);
  const [mapUri, setMapUri] = useState<string | null>(null);
  const [mapState, setMapState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [customize, setCustomize] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const big = useRef<ComponentRef<typeof View>>(null);
  const look = settings.shareLook;
  const style = (CARD_STYLES as readonly string[]).includes(look.style) ? (look.style as CardStyle) : 'panel';

  useEffect(() => {
    void (async () => {
      const x = await repos.activities.get(id);
      setA(x);
      if (!x) return;
      // The privacy zone is left out of the picture, as it is from shared files.
      const segs = trimPrivacyZone(await repos.activities.segments(id), settings.privacyZone);
      setLines(segs.filter((s) => s.length > 1).map((s) => s.map((p) => ({ lat: p.lat, lon: p.lon }))));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, repos]);

  const lineForMap = look.line === '#FFFFFF' ? BRAND.green : look.line;
  useEffect(() => {
    if (!settings.allowOnlineServices || lines.flat().length < 2) return;
    let live = true;
    setMapState('loading');
    mapPicture(lines, MAP_STYLES[settings.mapStyle === 'dark' ? 'dark' : settings.mapStyle === 'light' ? 'light' : 'outdoor'].url, lineForMap)
      .then((uri) => {
        if (!live) return;
        setMapUri(uri);
        setMapState(uri ? 'idle' : 'failed');
      })
      .catch(() => live && setMapState('failed'));
    return () => {
      live = false;
    };
  }, [lines, settings.allowOnlineServices, settings.mapStyle, lineForMap]);

  const data: CardData | null = useMemo(() => {
    if (!a) return null;
    const info = SPORT_INFO[a.sport];
    const all: Record<string, CardStat> = {};
    const d = splitValue(f.distance(a.distance));
    all.distance = { key: 'distance', label: 'Distance', ...d };
    all.time = { key: 'time', label: 'Time', ...shortTime(a.movingTime) };
    const sp = splitValue(usesSpeed(a.sport) ? f.speed(a.averageSpeed) : f.pace(a.averageSpeed));
    all.speed = { key: 'speed', label: usesSpeed(a.sport) ? 'Speed' : 'Pace', ...sp };
    all.climb = { key: 'climb', label: 'Climb', ...splitValue(f.elevation(a.gain)) };
    if (a.steps != null) all.steps = { key: 'steps', label: 'Steps', value: a.steps.toLocaleString(), unit: '' };
    const kcal = caloriesBurned(a, settings.weightKg);
    if (kcal != null) all.calories = { key: 'calories', label: 'Calories', value: String(Math.round(kcal.kcal)), unit: 'kcal' };
    const stats = look.stats.map((k) => all[k]).filter((x): x is CardStat => !!x);
    return {
      title: a.name,
      sport: info.label,
      date: new Date(a.startedAt).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' }),
      stats: stats.length ? stats : [all.distance as CardStat],
      lines,
      mapUri,
      attribution: MAP_ATTRIBUTION,
    };
  }, [a, f, lines, mapUri, look.stats, settings.weightKg]);

  if (a === undefined) return <Screen title="Share your activity">{null}</Screen>;
  if (!a || !data)
    return (
      <Screen title="Share your activity">
        <Empty icon="hiking" title="Activity not found" body="It may have been deleted." />
      </Screen>
    );

  const setLook = (patch: Partial<typeof look>) => void setSetting('shareLook', { ...look, ...patch });
  const cardW = (screenW - spacing.md * 3) / 2;
  const bigW = 1080 / PixelRatio.get();
  const fileName = `${a.name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'activity'}-${style}.png`;
  const summary = `${a.name}: ${SPORT_INFO[a.sport].label.toLowerCase()} of ${f.distance(a.distance)} in ${shortTime(a.movingTime).value} ${shortTime(a.movingTime).unit}. Recorded with Tracking App.`;

  const picture = async (): Promise<string> => captureRef(big, { format: 'png', quality: 1, result: 'tmpfile' });
  const run = async (key: string, job: () => Promise<void>) => {
    setBusy(key);
    try {
      await job();
    } catch (e) {
      Alert.alert("Couldn't share the card", (e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const save = () =>
    run('save', async () => {
      const uri = RecordingNotification?.saveImageToGallery?.(await picture(), fileName) ?? null;
      if (uri) Alert.alert('Saved', 'The card is in your Pictures, in the Tracking App folder.');
      else Alert.alert("Couldn't save here", 'Use More, then choose your gallery or files app to keep it.');
    });
  const toApp = (key: string, pkg: string, name: string) =>
    run(key, async () => {
      const file = await picture();
      const uri = RecordingNotification?.saveImageToGallery?.(file, fileName) ?? null;
      if (uri && RecordingNotification?.shareImageToApp?.(uri, pkg)) return;
      if (!uri) {
        await Sharing.shareAsync(file, { mimeType: 'image/png', dialogTitle: `Share to ${name}` });
        return;
      }
      Alert.alert(`${name} isn't installed`, 'The card is saved in your Pictures. Use More to share it another way.');
    });
  const more = () =>
    run('more', async () => {
      if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this phone.');
      await Sharing.shareAsync(await picture(), { mimeType: 'image/png', dialogTitle: 'Share your activity' });
    });
  const copy = () =>
    run('copy', async () => {
      await Clipboard.setStringAsync(summary);
      Alert.alert('Copied', 'A short summary of this activity is copied. Paste it in any message.');
    });

  const shown = CARD_STYLES.filter((k) => k !== 'map' || settings.allowOnlineServices);
  const tile = (k: CardStyle): ReactNode => {
    const selected = k === style;
    const solid = SOLID_CARDS.includes(k);
    return (
      <Pressable
        key={k}
        onPress={() => setLook({ style: k })}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={`Card style ${CARD_STYLES.indexOf(k) + 1}`}
        style={{ width: cardW, height: cardW * 1.25, borderRadius: radii.lg, borderWidth: 3, borderColor: selected ? c.primary : 'transparent', overflow: 'hidden' }}
      >
        {!solid ? <Checker width={cardW - 6} height={cardW * 1.25 - 6} radius={radii.md} /> : null}
        <ShareCard style={k} data={data} look={look} width={cardW - 6} />
        {k === 'map' && mapState === 'loading' ? <ActivityIndicator style={{ position: 'absolute', top: cardW * 0.3, alignSelf: 'center' }} color={BRAND.green} /> : null}
        {selected ? (
          <View style={{ position: 'absolute', top: 8, right: 8, width: 26, height: 26, borderRadius: 13, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="check" size={18} color={c.onPrimary} />
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    <Screen
      title="Share your activity"
      subtitle={a.name}
      footer={
        <View style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {Platform.OS === 'android' ? <Action label="Instagram" icon="instagram" community colour="#C13584" busy={busy === 'ig'} onPress={() => void toApp('ig', 'com.instagram.android', 'Instagram')} /> : null}
            {Platform.OS === 'android' ? <Action label="Facebook" icon="facebook" community colour="#1877F2" busy={busy === 'fb'} onPress={() => void toApp('fb', 'com.facebook.katana', 'Facebook')} /> : null}
            <Action label="Copy text" icon="content-copy" busy={busy === 'copy'} onPress={() => void copy()} />
            <Action label="Save" icon="file-download" busy={busy === 'save'} onPress={() => void save()} />
            <Action label="More" icon="more-horiz" busy={busy === 'more'} onPress={() => void more()} />
            <Action label="Customize" icon="auto-awesome" onPress={() => setCustomize(true)} />
          </View>
        </View>
      }
    >
      <T v="bodyMd" tone="muted">
        Pick a card. Cards with squares behind them are see-through, so they sit on top of a photo in a story.
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>{shown.map(tile)}</View>
      {mapState === 'failed' ? (
        <T v="bodySm" tone="muted">
          The map picture couldn't load, so the map card shows the route line only.
        </T>
      ) : null}
      <ToggleRow icon="ios-share" title="Show this after each recording" value={settings.shareAfterRecording} onChange={(v) => void setSetting('shareAfterRecording', v)} />

      {/* The chosen card at full size, off screen; this is what gets saved and shared. */}
      <View style={{ position: 'absolute', left: -10_000, top: 0 }} pointerEvents="none">
        <View ref={big} collapsable={false} style={{ width: bigW, backgroundColor: 'transparent' }}>
          <ShareCard style={style} data={data} look={look} width={bigW} />
        </View>
      </View>

      <Sheet open={customize} onClose={() => setCustomize(false)} title="Customize the card">
        <SheetRow title="Numbers on the card (up to 3 on most cards)">
          {STAT_CHOICES.map((s) => {
            const on = look.stats.includes(s.key);
            return (
              <Chip
                key={s.key}
                label={s.label}
                selected={on}
                onPress={() => setLook({ stats: on ? look.stats.filter((k) => k !== s.key) : [...look.stats, s.key] })}
              />
            );
          })}
        </SheetRow>
        <SheetRow title="Route line colour">
          {LINE_COLOURS.map((l) => (
            <Chip key={l.key} label={l.label} selected={look.line === l.key} onPress={() => setLook({ line: l.key })} />
          ))}
        </SheetRow>
        <SheetRow title="Text on see-through cards">
          <Chip label="White" selected={look.ink === 'light'} onPress={() => setLook({ ink: 'light' })} />
          <Chip label="Dark" selected={look.ink === 'dark'} onPress={() => setLook({ ink: 'dark' })} />
        </SheetRow>
        <ToggleRow icon="title" title="Show the activity name" value={look.title} onChange={(v) => setLook({ title: v })} />
        <ToggleRow icon="navigation" title="Show Tracking App" value={look.brand} onChange={(v) => setLook({ brand: v })} />
      </Sheet>
    </Screen>
  );
}
