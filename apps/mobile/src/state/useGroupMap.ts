import { haversine, lastSeenText, predictPosition, riderAgeMs, riderColor, riderFreshness, type LatLng } from '@tracking/core';
import { createElement, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { RiderPin } from '../components/RiderPin';
import type { MapLine, MapPin } from '../components/TrailMap';
import { useFormat } from '../lib/format';
import { useApp } from './app';
import { useGroupRide } from './useGroupRide';

export interface GroupRider {
  uid: string;
  name: string;
  color: string;
  at: LatLng | null;
  /** Metres from this phone, when both positions are known. */
  distance: number | null;
  seen: string;
  freshness: 'live' | 'stale' | 'lost';
}

/** Ticks once a second while the group has riders, so positions glide and "seen" times count up. */
function useTick(on: boolean): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

/** The other riders in the group, for the map and the riders list. Empty when not in a group. */
export function useGroupRiders(me: LatLng | null): GroupRider[] {
  const g = useGroupRide();
  const { settings } = useApp();
  const myId = g.active?.uid ?? null;
  const on = !!g.active && settings.groupRides;
  const now = useTick(on && Object.keys(g.riders).length > 0);
  return useMemo(() => {
    if (!on) return [];
    const out: GroupRider[] = [];
    for (const m of g.members) {
      if (m.uid === myId || m.role !== 'rider') continue;
      const track = g.riders[m.uid];
      const latest = track?.latest ?? null;
      const age = track ? riderAgeMs(track, now) : Number.POSITIVE_INFINITY;
      const freshness = track ? riderFreshness(track, now) : 'lost';
      const at = latest ? (freshness === 'live' ? predictPosition(latest, age) : { lat: latest.lat, lon: latest.lon }) : null;
      out.push({
        uid: m.uid,
        name: m.name,
        color: riderColor(m.slot),
        at,
        distance: at && me ? haversine(me, at) : null,
        seen: lastSeenText(age),
        freshness,
      });
    }
    return out;
  }, [on, g.members, g.riders, myId, now, me?.lat, me?.lon]);
}

/** Pins and trail lines for the other riders, to add to a map. */
export function useGroupMapLayers(me: LatLng | null): { pins: MapPin[]; lines: MapLine[]; riders: GroupRider[] } {
  const g = useGroupRide();
  const riders = useGroupRiders(me);
  const f = useFormat();
  const lines = useMemo(() => {
    const out: MapLine[] = [];
    for (const r of riders) {
      const trail = g.riders[r.uid]?.trail;
      if (trail && trail.length >= 2) out.push({ id: `group-${r.uid}`, points: trail, color: r.color, width: 4, opacity: r.freshness === 'lost' ? 0.5 : 0.9 });
    }
    return out;
  }, [riders.map((r) => `${r.uid}:${r.color}:${r.freshness}`).join(','), g.riders]);
  const pins: MapPin[] = riders
    .filter((r): r is GroupRider & { at: LatLng } => r.at !== null)
    .map((r) => ({
      id: `rider-${r.uid}`,
      at: r.at,
      color: r.color,
      label: r.name,
      children: createElement(RiderPin, { name: r.name, color: r.color, faded: r.freshness !== 'live' }),
      onPress: () => Alert.alert(r.name, [r.distance !== null ? `${f.distance(r.distance)} away` : null, `Seen ${r.seen}`].filter(Boolean).join('\n')),
    }));
  return { pins, lines, riders };
}
