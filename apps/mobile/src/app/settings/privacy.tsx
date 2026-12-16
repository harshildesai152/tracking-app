import type { LatLng } from '@tracking/core';
import { radii, spacing } from '@tracking/ui-tokens';
import { useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { InfoTip } from '../../components/InfoTip';
import { Screen } from '../../components/Screen';
import { TrailMap, type TrailMapHandle } from '../../components/TrailMap';
import { Button, Chip, Notice, T } from '../../components/ui';
import { useFormat } from '../../lib/format';
import { currentPosition } from '../../lib/location';
import { useApp } from '../../state/app';

const RADII = [200, 500, 1000, 2000];

export default function PrivacyScreen() {
  const { settings, setSetting, colors: c } = useApp();
  const f = useFormat();
  const map = useRef<TrailMapHandle>(null);
  const zone = settings.privacyZone;
  const [center, setCenter] = useState<LatLng | null>(zone ? { lat: zone.lat, lon: zone.lon } : null);
  const [radius, setRadius] = useState(zone?.radius ?? 500);

  const useHere = async () => {
    try {
      const p = await currentPosition();
      if (!p) throw new Error('Your position is not available yet.');
      setCenter({ lat: p.lat, lon: p.lon });
      map.current?.centerOn(p, 14);
    } catch (e) {
      Alert.alert('Location unavailable', (e as Error).message);
    }
  };

  return (
    <Screen
      title="Privacy zone"
      subtitle="Hide where your activities start and end"
      right={
        <InfoTip title="Privacy zone">
          Points inside the zone are left out of every GPX file and summary you share. Your own copy on the phone keeps the full track.
        </InfoTip>
      }
      footer={
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {zone ? <Button label="Remove zone" kind="outline" style={{ flex: 1 }} onPress={() => setSetting('privacyZone', null).then(() => setCenter(null))} /> : null}
          <Button label="Save zone" style={{ flex: 1 }} disabled={!center} onPress={() => center && setSetting('privacyZone', { ...center, radius })} />
        </View>
      }
    >
      <View style={{ height: 280, borderRadius: radii.lg, overflow: 'hidden' }}>
        <TrailMap
          ref={map}
          initialCenter={center ?? undefined}
          initialZoom={14}
          onPress={setCenter}
          pins={center ? [{ id: 'z', at: center, color: c.error, size: 18 }] : []}
        />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Chip label="Use my location" icon="my-location" onPress={useHere} />
        {settings.homeAddress ? (
          <Chip
            label="Use my home address"
            icon="home"
            onPress={() => {
              const h = settings.homeAddress;
              if (!h) return;
              setCenter({ lat: h.lat, lon: h.lon });
              map.current?.centerOn(h, 14);
            }}
          />
        ) : null}
        {RADII.map((r) => (
          <Chip key={r} label={f.distance(r)} selected={radius === r} onPress={() => setRadius(r)} />
        ))}
      </View>
      {!center ? <Notice>Tap the map or use your location to set the centre.</Notice> : <T tone="muted">{`Centre ${center.lat.toFixed(4)}, ${center.lon.toFixed(4)} • radius ${f.distance(radius)}`}</T>}
    </Screen>
  );
}
