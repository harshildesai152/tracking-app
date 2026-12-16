import { haversine, type LatLng } from '@tracking/core';
import { describeWeather, OSM_FIX_THE_MAP, reverseGeocode, VALHALLA_ATTRIBUTION, windFrom } from '@tracking/providers';
import { radii, spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ElevationChart } from '../../components/ElevationChart';
import { MenuSheet } from '../../components/ActionMenu';
import { HomePin } from '../../components/HomePin';
import { InfoTip } from '../../components/InfoTip';
import { PlaceCard, type PlaceCardAction } from '../../components/PlaceCard';
import { PlanMenu } from '../../components/PlanMenu';
import { Sheet } from '../../components/Sheet';
import { SurfaceBar } from '../../components/SurfaceBar';
import { TrailMap, type TrailMapHandle } from '../../components/TrailMap';
import { Button, Chip, Icon, IconButton, Notice, Pill, SectionTitle, StatRow, T } from '../../components/ui';
import { DIFFICULTY_LABEL, useFormat } from '../../lib/format';
import { currentPosition } from '../../lib/location';
import { providerContext } from '../../lib/providers';
import { activeRouteFrom, savePlanned } from '../../lib/routes';
import { session } from '../../lib/session';
import { inMode, SPORT_INFO, SPORT_ORDER } from '../../lib/sports';
import { useLiveOrHome } from '../../lib/useLiveOrHome';
import { useWeather } from '../../lib/useWeather';
import { useApp } from '../../state/app';
import { usePlanner } from '../../state/planner';

export default function PlanScreen() {
  const { colors: c, repos, settings, dataChanged } = useApp();
  const p = usePlanner();
  const f = useFormat();
  const insets = useSafeAreaInsets();
  const map = useRef<TrailMapHandle>(null);
  const [me, setMe] = useState<LatLng | null>(null);
  const [offlineReady, setOfflineReady] = useState(false);
  const [busy, setBusy] = useState<'save' | 'nav' | 'offline' | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sportOpen, setSportOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [picked, setPicked] = useState<{ at: LatLng; name: string | null; address: string | null; loading: boolean } | null>(null);
  const pickSeq = useRef(0);
  const weatherAt = p.waypoints[0] ?? me;
  const { forecast } = useWeather(weatherAt);

  // Only the types of the app mode (Fitness, Travel or Both), in the usual order.
  const sports = useMemo(
    () => [...settings.sports, ...SPORT_ORDER.filter((s) => !settings.sports.includes(s))].filter((s) => inMode(s, settings.trackMode)),
    [settings.sports, settings.trackMode],
  );
  useEffect(() => {
    // A new plan starts with a type from the app mode; a saved route being edited keeps its own type.
    if (!p.editingId && !inMode(p.sport, settings.trackMode) && sports[0]) p.setSport(sports[0]);
  }, [settings.trackMode, p.sport, p.editingId, sports]);

  // Opens on the live position when location is on, and on the saved home address when it is off.
  // A route already on the map stays in view.
  const [startCenter] = useState(settings.lastMapCenter ?? settings.homeAddress ?? undefined);
  const hasStops = useRef(false);
  hasStops.current = p.waypoints.length > 0;
  const { mode, home } = useLiveOrHome(map, { zoom: 13, canMove: () => !hasStops.current, onLive: setMe });

  useEffect(() => {
    if (p.route) map.current?.fitTo(p.route.coordinates, 56);
  }, [p.route]);

  useEffect(() => {
    const at = p.waypoints[0] ?? me;
    if (!at) return setOfflineReady(false);
    repos.offline.regionsAt(at.lat, at.lon).then((r) => setOfflineReady(r.some((x) => x.status === 'complete')));
  }, [p.waypoints, me, repos]);

  /** Tapping the map picks a place and shows its card, with the address when online services are on. */
  const pick = (at: LatLng) => {
    const seq = ++pickSeq.current;
    const zone = settings.privacyZone;
    if (zone && haversine(at, zone) <= zone.radius) {
      setPicked({ at, name: 'Inside your privacy zone', address: null, loading: false });
      return;
    }
    const online = settings.allowOnlineServices;
    setPicked({ at, name: null, address: null, loading: online });
    if (!online) return;
    reverseGeocode(providerContext(), at)
      .then((place) => {
        if (seq !== pickSeq.current) return;
        setPicked((cur) => (cur ? { ...cur, name: place?.name ?? null, address: place?.detail ?? null, loading: false } : cur));
      })
      .catch(() => {
        if (seq === pickSeq.current) setPicked((cur) => (cur ? { ...cur, loading: false } : cur));
      });
  };

  const pickedName = picked ? picked.name ?? `${picked.at.lat.toFixed(5)}, ${picked.at.lon.toFixed(5)}` : '';
  const placeActions: PlaceCardAction[] = [];
  if (picked) {
    const at = picked.at;
    const name = picked.name ?? undefined;
    const done = () => setPicked(null);
    if (!p.waypoints.length) {
      placeActions.push({ key: 'start', label: 'Start here', icon: 'trip-origin', kind: 'tonal', onPress: () => (p.setEndpoint('start', at, name), done()) });
      placeActions.push({
        key: 'to',
        label: 'Route to here',
        icon: 'directions',
        kind: 'primary',
        onPress: async () => {
          done();
          const pos = me ?? (await currentPosition().catch(() => null));
          if (!pos) {
            Alert.alert('Location unavailable', 'Your location is needed to plan from where you are. This place is set as the start instead.');
            p.setEndpoint('start', at, name);
            return;
          }
          setMe(pos);
          p.setEndpoint('start', pos, 'My location');
          p.setEndpoint('end', at, name);
        },
      });
    } else {
      placeActions.push({
        key: 'end',
        label: p.waypoints.length === 1 ? 'Route to here' : 'Add to end',
        icon: 'add-location',
        kind: 'primary',
        onPress: () => {
          done();
          if (p.loop) p.insertWaypoint(p.waypoints.length - 1, at, name);
          else p.addWaypoint(at, name);
        },
      });
      if (p.waypoints.length >= 2) placeActions.push({ key: 'along', label: 'Add along the way', icon: 'alt-route', kind: 'tonal', onPress: () => (p.addAlongTheWay(at, name), done()) });
      placeActions.push({ key: 'start', label: 'Start here', icon: 'trip-origin', kind: 'outline', onPress: () => (p.setEndpoint('start', at, name), done()) });
    }
  }

  const route = p.route;
  const waypointsForSave = p.waypoints.map((w, i) => ({ lat: w.lat, lon: w.lon, ...(w.name ? { name: w.name } : {}), kind: i === 0 ? ('start' as const) : i === p.waypoints.length - 1 ? ('end' as const) : ('via' as const) }));

  const save = async (): Promise<string | null> => {
    if (!route) return null;
    const id = await savePlanned(repos, route, p.sport, waypointsForSave, p.editingId);
    p.setEditingId(id);
    dataChanged();
    return id;
  };

  const onSave = async () => {
    setBusy('save');
    try {
      const id = await save();
      if (id) router.push(`/route/${id}`);
    } finally {
      setBusy(null);
    }
  };

  const onNavigate = async () => {
    if (session.active) {
      Alert.alert('A recording is running', 'Finish or discard it on the Navigate tab first.');
      return;
    }
    setBusy('nav');
    try {
      const id = await save();
      const saved = id ? await repos.routes.get(id) : null;
      if (!saved) return;
      await session.start(p.sport, activeRouteFrom(saved));
      router.push('/navigate');
    } catch (e) {
      Alert.alert('Navigation could not start', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const onOffline = async () => {
    setBusy('offline');
    try {
      const id = await save();
      if (id) router.push(`/offline?routeId=${id}`);
    } finally {
      setBusy(null);
    }
  };

  const weather = forecast ? describeWeather(forecast.current.weatherCode) : null;
  const start = p.waypoints[0];
  const end = p.waypoints.length > 1 ? p.waypoints[p.waypoints.length - 1] : undefined;
  const label = (w: { name?: string; lat: number; lon: number } | undefined, fallback: string) => w?.name ?? (w ? `${w.lat.toFixed(4)}, ${w.lon.toFixed(4)}` : fallback);

  const lines = [
    ...p.routes.map((r, i) => ({ id: `alt${i}`, points: r.coordinates, color: i === p.selected ? c.primary : c.outline, width: i === p.selected ? 5 : 4, arrows: i === p.selected })).sort((a) => (a.id === `alt${p.selected}` ? 1 : -1)),
  ];
  // Start is a green dot, stops along the way are numbered 1, 2, 3, and the end is a flag.
  // On a loop the closing stop sits on the start, so only the start is drawn there.
  const last = p.waypoints.length - 1;
  const pinFor = (w: (typeof p.waypoints)[number], i: number) => {
    const isStart = i === 0;
    const isEnd = i === last && last > 0;
    const role = isStart ? 'Start' : isEnd ? 'End' : `Stop ${i}`;
    return {
      id: w.id,
      at: w,
      color: isEnd ? c.secondary : c.primary,
      label: `${role}: ${label(w, 'point')}`,
      onPress: () =>
        Alert.alert(`${role}`, label(w, 'Waypoint'), [
          { text: 'Remove', style: 'destructive', onPress: () => p.removeWaypoint(w.id) },
          { text: 'Cancel', style: 'cancel' },
        ]),
      children: (
        <View style={[s.pinBadge, { backgroundColor: isStart ? c.primary : isEnd ? c.secondary : c.surfaceContainerLowest, borderColor: isStart || isEnd ? '#FFFFFF' : c.primary }]}>
          {isStart ? (
            <Icon name="trip-origin" size={12} color={c.onPrimary} />
          ) : isEnd ? (
            <Icon name="flag" size={13} color={c.onSecondary} />
          ) : (
            <T v="labelSm" style={{ color: c.primary }}>
              {String(i)}
            </T>
          )}
        </View>
      ),
    };
  };
  const pins = [
    ...(mode === 'home' && home && !p.waypoints.length
      ? [{ id: 'home', at: home, color: c.primary, label: `Home: ${home.label}`, onPress: () => pick(home), children: <HomePin color={c.primary} /> }]
      : []),
    ...p.waypoints.map(pinFor).filter((_, i) => !(p.loop && i === last)),
    ...(picked
      ? [
          {
            id: 'picked',
            at: picked.at,
            color: c.tertiary,
            label: 'Picked place',
            children: (
              <View style={s.pickedPin}>
                <Icon name="place" size={36} color={c.tertiary} />
              </View>
            ),
          },
        ]
      : []),
  ];

  const menuItems = [
    { key: 'undo', label: 'Undo', icon: 'undo' as const, onPress: p.undo, disabled: !p.canUndo },
    { key: 'redo', label: 'Redo', icon: 'redo' as const, onPress: p.redo, disabled: !p.canRedo },
    { key: 'reverse', label: 'Reverse route', icon: 'swap-vert' as const, onPress: p.reverse, disabled: p.waypoints.length < 2 },
    { key: 'loop', label: 'Round trip', icon: 'loop' as const, onPress: p.toggleLoop, disabled: p.waypoints.length < 2 && !p.loop, checked: p.loop },
    { key: 'list', label: 'Edit stops', icon: 'edit-location-alt' as const, onPress: () => router.push('/planner/waypoints'), disabled: !p.waypoints.length },
    ...(p.roundTrip ? [{ key: 'another', label: 'Another loop', icon: 'refresh' as const, onPress: () => p.setRoundTrip({ ...p.roundTrip!, seed: p.roundTrip!.seed + 1 }) }] : []),
    { key: 'climbs', label: 'Climbs on this route', icon: 'trending-up' as const, onPress: () => router.push('/climbs'), disabled: !route },
    { key: 'pois', label: 'Water, huts and more', icon: 'water-drop' as const, onPress: () => router.push('/pois'), disabled: !route },
    { key: 'offline', label: 'Save and download offline', icon: 'download-for-offline' as const, onPress: () => void onOffline(), disabled: !route },
    {
      key: 'reset',
      label: 'Reset route',
      icon: 'restart-alt' as const,
      danger: true,
      disabled: !p.waypoints.length && !p.roundTrip,
      onPress: () =>
        Alert.alert('Reset this route?', 'All waypoints are removed. Saved routes are not changed.', [
          { text: 'Reset', style: 'destructive', onPress: () => (p.clear(), setPicked(null)) },
          { text: 'Cancel', style: 'cancel' },
        ]),
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={[s.header, { paddingTop: insets.top + spacing.sm, backgroundColor: c.surfaceContainerLowest, borderBottomColor: c.outlineVariant }]}>
        <View style={s.rowBetween}>
          <View style={s.row}>
            <View style={[s.logo, { backgroundColor: c.primary }]}>
              <Icon name="explore" size={16} color={c.onPrimary} />
            </View>
            <T v="headlineSm">{p.editingId ? 'Edit route' : 'Plan'}</T>
          </View>
          <View style={s.row}>
            {weather && forecast ? <Pill icon={weather.icon as never} label={`${f.temp(forecast.current.temperature)} • ${weather.label}`} /> : null}
            <IconButton icon="more-vert" label="Route menu" onPress={() => setMenuOpen(true)} size={36} />
          </View>
        </View>
        <View style={[s.abBox, { backgroundColor: c.surfaceContainerLow, borderColor: c.outlineVariant }]}>
          <View style={s.abDots}>
            <View style={[s.dot, { backgroundColor: c.primary }]} />
            <View style={[s.dotLine, { backgroundColor: c.outlineVariant }]} />
            <View style={[s.dot, { backgroundColor: c.secondary }]} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Pressable onPress={() => router.push('/search?target=start')} style={[s.abRow, { borderBottomColor: c.outlineVariant, borderBottomWidth: StyleSheet.hairlineWidth }]} accessibilityLabel="Choose start">
              <T numberOfLines={1} tone={start ? 'default' : 'muted'} style={{ flex: 1 }}>
                {label(start, 'Search or tap the map for a start')}
              </T>
              <T v="labelMd" tone="primary">
                Start
              </T>
            </Pressable>
            <Pressable onPress={() => router.push('/search?target=end')} style={s.abRow} accessibilityLabel="Choose destination">
              <T numberOfLines={1} tone={end || p.roundTrip ? 'default' : 'muted'} style={{ flex: 1 }}>
                {p.roundTrip ? `Round trip of about ${f.distance(p.roundTrip.length)}` : label(end, 'Add a destination')}
              </T>
              <T v="labelMd" tone="secondary">
                {p.roundTrip ? 'Loop' : p.waypoints.length > 2 ? `${p.waypoints.length - 2} via` : 'End'}
              </T>
            </Pressable>
          </View>
        </View>
        <Pressable
          onPress={() => setSportOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Route type: ${SPORT_INFO[p.sport].label}. Tap to change`}
          style={({ pressed }) => [s.sportButton, { backgroundColor: c.surfaceContainer, opacity: pressed ? 0.8 : 1 }]}
        >
          <Icon name={SPORT_INFO[p.sport].icon} size={18} color={c[SPORT_INFO[p.sport].tone]} />
          <T v="labelLg">{SPORT_INFO[p.sport].label}</T>
          <Icon name="expand-more" size={20} color={c.onSurfaceVariant} />
        </Pressable>
      </View>

      <View style={{ flex: 1 }}>
        <TrailMap
          ref={map}
          {...(startCenter ? { initialCenter: startCenter, initialZoom: 13 } : {})}
          lines={lines}
          pins={pins}
          onPress={pick}
          compassTop={spacing.md}
          layers
        />
        <View style={s.mapControls}>
          <IconButton icon="layers" label="Map layers" onPress={() => router.push('/layers')} />
          <IconButton
            icon="my-location"
            label="Centre on my location"
            onPress={async () => {
              const pos = await currentPosition().catch((e: Error) => {
                Alert.alert('Location unavailable', e.message);
                return null;
              });
              if (pos) {
                setMe(pos);
                map.current?.centerOn(pos);
              }
            }}
          />
          {me ? <IconButton icon="add-location-alt" label="Add my location as a waypoint" onPress={() => p.addWaypoint(me, 'My location')} /> : null}
        </View>
        {!picked ? (
          <View style={s.badges}>
            {offlineReady ? <Pill icon="offline-pin" label="Offline map ready" inverse /> : null}
            {!p.waypoints.length ? <Pill icon="touch-app" label="Tap the map to pick a place" inverse /> : null}
          </View>
        ) : null}
        {p.loading ? (
          <View style={[s.loading, { backgroundColor: c.surfaceContainerLowest }]}>
            <ActivityIndicator color={c.primary} size="small" />
            <T v="labelMd">Planning route</T>
          </View>
        ) : null}
        {picked ? (
          <PlaceCard
            title={pickedName}
            address={picked.address}
            loading={picked.loading}
            distanceFromYou={me ? f.distance(haversine(me, picked.at)) : null}
            actions={placeActions}
            onClose={() => setPicked(null)}
          />
        ) : null}
      </View>
      <PlanMenu open={menuOpen} onClose={() => setMenuOpen(false)} items={menuItems} />
      <MenuSheet
        open={sportOpen}
        onClose={() => setSportOpen(false)}
        title="Route type"
        actions={sports.map((sp) => ({
          key: sp,
          label: SPORT_INFO[sp].label,
          icon: sp === p.sport ? 'check-circle' : SPORT_INFO[sp].icon,
          onPress: () => p.setSport(sp),
        }))}
      />
      <Sheet open={detailsOpen} onClose={() => setDetailsOpen(false)} title="Route details">
        {route?.surfaces.length ? (
          <View style={{ gap: spacing.sm }}>
            <SectionTitle>Surface</SectionTitle>
            <SurfaceBar items={route.surfaces} />
          </View>
        ) : null}
        {route?.wayTypes.length ? (
          <View style={{ gap: spacing.sm }}>
            <SectionTitle>Way types</SectionTitle>
            <SurfaceBar items={route.wayTypes} />
          </View>
        ) : null}
      </Sheet>

      <View style={[s.sheet, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }]}>
        <View style={[s.handle, { backgroundColor: c.outlineVariant }]} />
        <ScrollView contentContainerStyle={{ gap: spacing.lg, paddingBottom: spacing.lg }} style={{ maxHeight: 360 }}>
          {p.error ? (
            <Notice tone="error">
              {p.error}
            </Notice>
          ) : null}
          {route ? (
            <>
              <View style={s.rowBetween}>
                <View style={{ flex: 1 }}>
                  <T v="headlineMd" numberOfLines={2}>
                    {p.roundTrip ? `${SPORT_INFO[p.sport].label} loop` : `${SPORT_INFO[p.sport].label} route`}
                  </T>
                  <T v="bodySm" tone="muted">
                    {SPORT_INFO[p.sport].label} • {DIFFICULTY_LABEL[route.difficulty]}
                    {p.routes.length > 1 ? ` • Option ${p.selected + 1} of ${p.routes.length}` : ''}
                  </T>
                </View>
                {forecast ? <Pill icon="air" label={`${Math.round(forecast.current.windSpeed)} km/h ${windFrom(forecast.current.windDirection)}`} tone="primary" /> : null}
              </View>
              <StatRow
                items={[
                  { label: 'Distance', value: f.distance(route.distance) },
                  { label: 'Est. time', value: f.duration(route.duration) },
                  { label: 'Climb', value: `↑ ${f.elevation(route.gain)}` },
                  { label: 'Descent', value: `↓ ${f.elevation(route.loss)}` },
                ]}
              />
              <View style={{ gap: spacing.xs }}>
                <SectionTitle
                  right={
                    <T v="monoSm" tone="muted">
                      {route.maxEle !== null ? `Max ${f.elevation(route.maxEle)}` : ''}
                    </T>
                  }
                >
                  Elevation profile
                </SectionTitle>
                <ElevationChart points={route.coordinates} />
              </View>
              {route.surfaces.length || route.wayTypes.length || p.routes.length > 1 ? (
                <View style={s.rowWrap}>
                  {route.surfaces.length || route.wayTypes.length ? <Chip label="Route details" icon="terrain" onPress={() => setDetailsOpen(true)} /> : null}
                  {p.routes.length > 1 ? <Chip label={`Compare ${p.routes.length} options`} icon="compare-arrows" onPress={() => router.push('/planner/compare')} /> : null}
                </View>
              ) : null}
              <View style={s.actions}>
                <Button
                  label={p.editingId ? 'Save changes' : 'Save'}
                  icon="bookmark-add"
                  kind="tonal"
                  onPress={onSave}
                  loading={busy === 'save' || busy === 'offline'}
                  style={{ flex: 1 }}
                />
                <Button label="Start" icon="navigation" onPress={onNavigate} loading={busy === 'nav'} style={{ flex: 1 }} />
              </View>
              {route.provider === 'valhalla' ? (
                <Pressable onPress={() => void Linking.openURL(OSM_FIX_THE_MAP)} accessibilityRole="link" accessibilityLabel="Report a map error on OpenStreetMap">
                  <T v="bodySm" tone="muted">
                    {VALHALLA_ATTRIBUTION}. <T v="bodySm" tone="primary">Report a map error</T>
                  </T>
                </Pressable>
              ) : (
                <T v="bodySm" tone="muted">
                  Routes by openrouteservice with your own key, data © OpenStreetMap contributors.
                </T>
              )}
            </>
          ) : !p.error && !p.loading ? (
            <View style={{ gap: spacing.md }}>
              <View style={s.row}>
                <T v="titleLg" style={{ flexShrink: 1 }}>
                  {p.waypoints.length === 1 ? 'Add a destination, or make a loop' : 'Plan a route'}
                </T>
                <InfoTip title="How to plan a route">
                  Tap the map to pick a place, then choose Start here or Route to here. Pick more places to add them to the end or along the way. Search finds places by name. Undo, Reverse, Round trip, climbs and offline download are in the ⋮ menu at the top.
                </InfoTip>
              </View>
              <T tone="muted">Tap the map or search for a place.</T>
              {p.waypoints.length === 1 ? (
                <View style={s.rowWrap}>
                  {[5000, 10_000, 20_000, 40_000].map((len) => (
                    <Chip key={len} label={`${f.distance(len)} loop`} icon="loop" onPress={() => p.setRoundTrip({ length: len, seed: 1 })} />
                  ))}
                </View>
              ) : null}
              <Button label="Search places" icon="search" kind="tonal" onPress={() => router.push('/search?target=end')} />
            </View>
          ) : null}
          {p.roundTrip && !route && !p.loading ? <Button label="Plan A to B instead" kind="ghost" onPress={() => p.setRoundTrip(null)} /> : null}
        </ScrollView>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  sportButton: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs, paddingVertical: spacing.xs + 2, paddingHorizontal: spacing.md, borderRadius: radii.full },
  header: { paddingHorizontal: spacing.page, paddingBottom: spacing.md, gap: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, zIndex: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  logo: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginRight: spacing.xs },
  abBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.sm },
  abDots: { alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.xs },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotLine: { width: 2, height: 16 },
  abRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs + 2 },
  mapControls: { position: 'absolute', top: spacing.md, right: spacing.md, gap: spacing.sm },
  badges: { position: 'absolute', bottom: spacing.xl, left: spacing.md, gap: spacing.sm, alignItems: 'flex-start' },
  loading: { position: 'absolute', top: spacing.md, alignSelf: 'center', flexDirection: 'row', gap: spacing.sm, alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.full },
  sheet: { marginTop: -spacing.md, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.page, paddingTop: spacing.sm },
  handle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm },
  pinBadge: { width: 24, height: 24, borderRadius: 12, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  pickedPin: { width: 36, height: 72, alignItems: 'center', justifyContent: 'flex-start' },
});
