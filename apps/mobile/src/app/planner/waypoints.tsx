import { spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { Alert, StyleSheet, View } from 'react-native';
import { ActionMenu } from '../../components/ActionMenu';
import { Screen } from '../../components/Screen';
import { Button, Card, IconButton, ListRow, Notice, SectionTitle, T, ToggleRow } from '../../components/ui';
import { useFormat } from '../../lib/format';
import { useApp } from '../../state/app';
import { usePlanner } from '../../state/planner';

export default function WaypointsScreen() {
  const { colors: c } = useApp();
  const p = usePlanner();
  const f = useFormat();
  const wps = p.waypoints;
  const along = (i: number) => {
    // Distance along the planned route to the nearest coordinate of each stop.
    const r = p.route;
    if (!r || p.roundTrip) return null;
    if (i === 0) return 0;
    if (i === wps.length - 1) return r.distance;
    return null;
  };

  return (
    <Screen
      title="Waypoints"
      right={
        <ActionMenu
          title="Waypoints"
          label="Waypoint options"
          actions={[
            { key: 'reverse', label: 'Reverse the route', icon: 'swap-vert', disabled: wps.length < 2, onPress: p.reverse },
            { key: 'undo', label: 'Undo', icon: 'undo', disabled: !p.canUndo, onPress: p.undo },
            { key: 'water', label: 'Add water on the way', icon: 'water-drop', onPress: () => router.push('/pois') },
            {
              key: 'clear',
              label: 'Delete all waypoints',
              icon: 'delete-outline',
              danger: true,
              disabled: !wps.length,
              onPress: () =>
                Alert.alert('Delete all waypoints?', 'The route on the Plan tab is cleared. Saved routes are not changed.', [
                  { text: 'Delete all', style: 'destructive', onPress: p.clear },
                  { text: 'Cancel', style: 'cancel' },
                ]),
            },
          ]}
        />
      }
      footer={<Button label={p.route ? `Done (${f.distance(p.route.distance)})` : 'Done'} onPress={() => router.back()} loading={p.loading} />}
    >
      <Card style={{ padding: 0 }}>
        <ListRow icon="trip-origin" title="Start point" subtitle={wps[0]?.name ?? (wps[0] ? `${wps[0].lat.toFixed(5)}, ${wps[0].lon.toFixed(5)}` : 'Search for a start')} onPress={() => router.push('/search?target=start')} />
        <ListRow
          icon="flag"
          title="End point"
          subtitle={p.loop ? 'Back at the start' : wps.length > 1 ? (wps[wps.length - 1]?.name ?? 'Picked on the map') : 'Search for a destination'}
          onPress={() => router.push('/search?target=end')}
        />
        <ListRow icon="add-location-alt" title="Add waypoint" subtitle="Search for a place to stop on the way" onPress={() => router.push('/search?target=via')} />
      </Card>
      <ToggleRow icon="loop" title="Round trip" subtitle="End where you started" value={p.loop} onChange={() => p.toggleLoop()} />
      {p.roundTrip ? <Notice>This is a generated loop from the start point. Stops are not used until you switch back to A to B.</Notice> : null}
      <SectionTitle>Route stops ({wps.length})</SectionTitle>
      {wps.length === 0 ? <T tone="muted">No stops yet. Tap the map on the Plan tab to add some.</T> : null}
      {wps.map((w, i) => {
        const d = along(i);
        return (
          <Card key={w.id} style={s.card}>
            <View style={[s.badge, { backgroundColor: i === 0 ? c.primary : i === wps.length - 1 ? c.secondary : c.surfaceContainerHigh }]}>
              <T v="labelLg" tone={i === 0 || i === wps.length - 1 ? 'onPrimary' : 'default'}>
                {i === 0 ? 'S' : i === wps.length - 1 ? 'E' : String(i)}
              </T>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="titleMd" numberOfLines={1}>
                {w.name ?? `${w.lat.toFixed(5)}, ${w.lon.toFixed(5)}`}
              </T>
              <T v="bodySm" tone="muted">
                {i === 0 ? 'Start' : i === wps.length - 1 ? 'Finish' : 'Stop'}
                {d !== null ? ` • ${f.distance(d)}` : ''}
              </T>
            </View>
            <IconButton icon="arrow-upward" label="Move up" size={32} disabled={i === 0} onPress={() => p.moveWaypoint(i, i - 1)} />
            <IconButton icon="arrow-downward" label="Move down" size={32} disabled={i === wps.length - 1} onPress={() => p.moveWaypoint(i, i + 1)} />
            <IconButton
              icon="close"
              label="Remove stop"
              size={32}
              onPress={() =>
                wps.length <= 2
                  ? Alert.alert('Remove this stop?', 'The route needs a start and an end.', [
                      { text: 'Remove', style: 'destructive', onPress: () => p.removeWaypoint(w.id) },
                      { text: 'Cancel', style: 'cancel' },
                    ])
                  : p.removeWaypoint(w.id)
              }
            />
          </Card>
        );
      })}
      {p.error ? <Notice tone="error">{p.error}</Notice> : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md },
  badge: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
