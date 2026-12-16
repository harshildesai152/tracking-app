import { MAP_ATTRIBUTION, OSM_ATTRIBUTION, FIRMS_ATTRIBUTION, previewTileUrl, RASTER_BASE_MAPS, rasterBaseMap, SPORT_OVERLAY_COLOR, type RasterBaseMap } from '@tracking/providers';
import type { AppSettings } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InfoTip } from '../components/InfoTip';
import { Icon, IconButton, Segmented, T, type IconName } from '../components/ui';
import { useMapKeys } from '../lib/mapKeys';
import { useApp, useColors } from '../state/app';

const TILE = 84;

/** One square choice in a row, like the map type picker. */
function Tile({ label, sub, selected, onPress, children, badge }: { label: string; sub?: string; selected: boolean; onPress: () => void; children: ReactNode; badge?: string }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={sub ? `${label}, ${sub}` : label} style={{ width: TILE + 8, alignItems: 'center', gap: 4 }}>
      <View style={[st.tile, { borderColor: selected ? c.primary : c.outlineVariant, borderWidth: selected ? 3 : 1, backgroundColor: c.surfaceContainer }]}>
        {children}
        {badge ? (
          <View style={[st.badge, { backgroundColor: c.tertiary }]}>
            <T v="labelSm" style={{ color: c.onTertiary, fontSize: 10 }}>
              {badge}
            </T>
          </View>
        ) : null}
      </View>
      <T v="labelMd" numberOfLines={1} style={{ textAlign: 'center' }}>
        {label}
      </T>
      {sub ? (
        <T v="labelSm" tone="muted" numberOfLines={1} style={{ textAlign: 'center', marginTop: -4 }}>
          {sub}
        </T>
      ) : null}
    </Pressable>
  );
}

/** A drawn tile: soft land colour with a symbol in a diamond. */
function Symbol({ icon, color, bg = '#DDE7C9', diamond = true }: { icon: IconName; color: string; bg?: string; diamond?: boolean }) {
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }]}>
      <View style={[st.road, { backgroundColor: '#FFFFFF', transform: [{ rotate: '35deg' }] }]} />
      <View style={[st.river, { backgroundColor: '#9BC9E8', transform: [{ rotate: '-25deg' }] }]} />
      {diamond ? (
        <View style={[st.diamond, { backgroundColor: color }]}>
          <View style={{ transform: [{ rotate: '-45deg' }] }}>
            <Icon name={icon} size={24} color="#FFFFFF" />
          </View>
        </View>
      ) : (
        <Icon name={icon} size={30} color={color} />
      )}
    </View>
  );
}

function Preview({ map, apiKey }: { map: RasterBaseMap; apiKey: string }) {
  const c = useColors();
  const [failed, setFailed] = useState(false);
  if ((map.key && !apiKey) || failed) {
    return (
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceContainerHigh }]}>
        <Icon name={failed ? 'cloud-off' : 'vpn-key'} size={26} color={c.onSurfaceVariant} />
      </View>
    );
  }
  return <Image source={{ uri: previewTileUrl(map, apiKey, 13) }} style={StyleSheet.absoluteFill} onError={() => setFailed(true)} accessibilityIgnoresInvertColors />;
}

function Section({ title, children, note }: { title: string; children: ReactNode; note?: string }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <T v="titleLg">{title}</T>
        {note ? <InfoTip title={title}>{note}</InfoTip> : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingVertical: 4 }}>
        {children}
      </ScrollView>
    </View>
  );
}

export default function LayersScreen() {
  const { settings, setSetting, colors: c } = useApp();
  const keys = useMapKeys();
  const insets = useSafeAreaInsets();
  const selected = rasterBaseMap(settings.baseMap);

  const pickBase = (m: RasterBaseMap | null) => {
    if (!m) return setSetting('baseMap', 'default');
    if (m.key && !keys?.[m.key]) {
      Alert.alert(`${m.label} needs a free key`, 'This map is free, but its provider asks each user to make their own key. You can add it in Settings, then pick the map again.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Add key', onPress: () => router.push('/settings/map-keys') },
      ]);
      return;
    }
    void setSetting('baseMap', m.id);
  };

  const sports: Array<{ key: AppSettings['sportOverlay']; label: string; icon: IconName }> = [
    { key: 'hiking', label: 'Hiking', icon: 'directions-walk' },
    { key: 'cycling', label: 'Cycling', icon: 'directions-bike' },
    { key: 'mtb', label: 'MTB', icon: 'terrain' },
  ];

  const attribution = [selected ? selected.attribution : MAP_ATTRIBUTION, settings.sportOverlay !== 'none' ? OSM_ATTRIBUTION : '', settings.showWildfires ? FIRMS_ATTRIBUTION : '']
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={{ flex: 1, backgroundColor: c.surfaceContainerLowest }}>
      <View style={[st.header, { paddingTop: insets.top + spacing.md }]}>
        <View style={[st.grabber, { backgroundColor: c.outlineVariant }]} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <T v="headlineMd" style={{ flex: 1 }}>
            Map layers
          </T>
          <IconButton icon="close" label="Close" onPress={() => router.back()} />
        </View>
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.page, gap: spacing.xl, paddingBottom: insets.bottom + spacing.section }}>
        <Section title="Map type" note={selected ? `${selected.label} has detail in ${selected.region}. Outside it you may see a blank or coarse map. Offline downloads always use the Default map.` : undefined}>
          <Tile label="Default" sub="Worldwide" selected={!selected} onPress={() => pickBase(null)}>
            <Symbol icon="map" color={c.primary} diamond={false} />
          </Tile>
          {RASTER_BASE_MAPS.map((m) => (
            <Tile key={m.id} label={m.label} sub={m.region} selected={selected?.id === m.id} onPress={() => pickBase(m)} badge={m.key && !keys?.[m.key] ? 'KEY' : undefined}>
              <Preview map={m} apiKey={m.key ? (keys?.[m.key] ?? '') : ''} />
            </Tile>
          ))}
        </Section>

        {!selected ? (
          <View style={{ gap: spacing.sm }}>
            <T v="labelMd" tone="muted">
              Default map look
            </T>
            <Segmented
              options={[
                { key: 'outdoor', label: 'Outdoor', icon: 'terrain' },
                { key: 'light', label: 'Light', icon: 'wb-sunny' },
                { key: 'dark', label: 'Night', icon: 'nights-stay' },
              ]}
              value={settings.mapStyle}
              onChange={(k) => setSetting('mapStyle', k)}
            />
          </View>
        ) : null}

        <Section title="Sport-specific routes" note={settings.sportOverlay !== 'none' ? 'Marked routes from OpenStreetMap. They show when you zoom in close.' : undefined}>
          <Tile label="None" selected={settings.sportOverlay === 'none'} onPress={() => setSetting('sportOverlay', 'none')}>
            <Symbol icon="layers-clear" color={c.onSurfaceVariant} diamond={false} />
          </Tile>
          {sports.map((sp) => (
            <Tile key={sp.key} label={sp.label} selected={settings.sportOverlay === sp.key} onPress={() => setSetting('sportOverlay', sp.key)}>
              <Symbol icon={sp.icon} color={SPORT_OVERLAY_COLOR[sp.key as 'hiking' | 'cycling' | 'mtb']} />
            </Tile>
          ))}
        </Section>

        <Section title="Heatmaps" note="Personal shows every activity recorded or imported on this phone. A global heatmap would need a server holding everyone's activities, so it isn't offered.">
          <Tile label="None" selected={settings.heatmap === 'none'} onPress={() => setSetting('heatmap', 'none')}>
            <Symbol icon="layers-clear" color={c.onSurfaceVariant} diamond={false} />
          </Tile>
          <Tile label="Personal" selected={settings.heatmap === 'personal'} onPress={() => setSetting('heatmap', 'personal')}>
            <Symbol icon="person" color="#C2185B" bg="#F6DCE4" />
          </Tile>
        </Section>

        <Section
          title="Map details"
          note={settings.showWildfires ? (keys?.firms ? 'Fires seen by NASA satellites in the last 24 hours.' : 'Add your free NASA FIRMS key in Settings to see wildfires.') : undefined}
        >
          <Tile label="Wildfires" selected={settings.showWildfires} onPress={() => setSetting('showWildfires', !settings.showWildfires)} badge={!keys?.firms ? 'KEY' : undefined}>
            <Symbol icon="local-fire-department" color="#D32F2F" bg="#F3E3D3" />
          </Tile>
        </Section>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <T v="titleLg">Offline maps</T>
            <T tone="muted">Show downloaded areas on the map</T>
          </View>
          <Switch
            value={settings.showOfflineAreas}
            onValueChange={(v) => setSetting('showOfflineAreas', v)}
            trackColor={{ true: c.primary, false: c.surfaceContainerHighest }}
            thumbColor={c.surfaceContainerLowest}
            accessibilityLabel="Show downloaded areas on the map"
          />
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
          <Pressable onPress={() => router.push('/offline')} style={st.link} accessibilityRole="button">
            <Icon name="cloud-download" color={c.onSurface} />
            <T v="labelLg">Manage downloads</T>
          </Pressable>
          <Pressable onPress={() => router.push('/settings/map-keys')} style={st.link} accessibilityRole="button">
            <Icon name="vpn-key" color={c.onSurface} />
            <T v="labelLg">Map keys</T>
          </Pressable>
        </View>

        <T v="labelSm" tone="muted">
          {attribution}
        </T>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  header: { paddingHorizontal: spacing.page, gap: spacing.sm },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2 },
  tile: { width: TILE, height: TILE, borderRadius: radii.md, overflow: 'hidden' },
  badge: { position: 'absolute', top: 4, right: 4, paddingHorizontal: 5, paddingVertical: 1, borderRadius: radii.sm },
  road: { position: 'absolute', width: 14, height: 160 },
  river: { position: 'absolute', width: 6, height: 160, left: 18 },
  diamond: { width: 40, height: 40, borderRadius: 8, transform: [{ rotate: '45deg' }], alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF' },
  link: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm },
});
