import { GROUP_MAX_MEMBERS, groupColors, haversine, lastSeenText, predictPosition, riderAgeMs, riderColor, riderFreshness, trailLinesForMap, type LatLng } from '@tracking/core';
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
  /** How the newest position came: over the internet or from a phone close by. */
  via: 'online' | 'nearby' | null;
  /** Build 97: the rider paused their recording. */
  paused: boolean;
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
  const { settings, colors } = useApp();
  const myId = g.active?.uid ?? null;
  const on = !!g.active && settings.groupRides;
  const now = useTick(on && Object.keys(g.riders).length > 0);
  return useMemo(() => {
    if (!on) return [];
    const out: GroupRider[] = [];
    // Build 101: no rider's colour may look like your own line or another rider's.
    const palette = groupColors(
      g.members.filter((m) => m.uid !== myId && m.role === 'rider').map((m) => m.slot),
      settings.recordLineColor ?? colors.secondary,
    );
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
        color: palette.get(m.slot) ?? riderColor(m.slot),
        at,
        distance: at && me ? haversine(me, at) : null,
        seen: lastSeenText(age),
        freshness,
        via: track?.via ?? null,
        paused: !!track?.latest?.paused,
      });
    }
    // Riders heard only from phones close by, before this phone has the member list (no internet yet).
    let extra = 0;
    for (const [uid, track] of Object.entries(g.riders)) {
      if (uid === myId || g.members.some((m) => m.uid === uid) || !track.latest) continue;
      const age = riderAgeMs(track, now);
      const freshness = riderFreshness(track, now);
      const at = freshness === 'live' ? predictPosition(track.latest, age) : { lat: track.latest.lat, lon: track.latest.lon };
      out.push({ uid, name: 'Rider', color: riderColor(GROUP_MAX_MEMBERS - 1 - (extra++ % GROUP_MAX_MEMBERS)), at, distance: me ? haversine(me, at) : null, seen: lastSeenText(age), freshness, via: track.via, paused: !!track.latest.paused });
    }
    return out;
  }, [on, g.members, g.riders, myId, now, me?.lat, me?.lon, settings.recordLineColor, colors.secondary]);
}

/** Build 91: friends' lines drawn before this time are hidden on the map ("Clear friends' lines"). */
let linesClearedAt = 0;
const clearListeners = new Set<() => void>();
export function clearGroupLines() {
  linesClearedAt = Date.now();
  for (const l of clearListeners) l();
}

/**
 * Pins and trail lines for the other riders, to add to a map. `since` (build 91) leaves out the part
 * of each line from before that time, such as before your own recording started.
 */
export function useGroupMapLayers(me: LatLng | null, since = 0): { pins: MapPin[]; lines: MapLine[]; riders: GroupRider[] } {
  const g = useGroupRide();
  const [cleared, setCleared] = useState(linesClearedAt);
  useEffect(() => {
    const l = () => setCleared(linesClearedAt);
    clearListeners.add(l);
    return () => void clearListeners.delete(l);
  }, []);
  const from = Math.max(since, cleared);
  const riders = useGroupRiders(me);
  const f = useFormat();
  const lines = useMemo(() => {
    const out: MapLine[] = [];
    for (const r of riders) {
      // GPS drift while a rider stands still is not drawn as movement, and (build 89) a gap or a
      // jump starts a new piece, so an old spot is never joined to the newest by a straight line.
      trailLinesForMap((g.riders[r.uid]?.trail ?? []).filter((p) => p.t >= from)).forEach((points, i) =>
        out.push({ id: `group-${r.uid}${i ? `-${i}` : ''}`, points, color: r.color, width: 4, opacity: r.freshness === 'lost' ? 0.5 : 0.9 }),
      );
    }
    return out;
  }, [riders.map((r) => `${r.uid}:${r.color}:${r.freshness}`).join(','), g.riders, from]);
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
