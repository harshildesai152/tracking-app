import type { LatLng } from '@tracking/core';
import type { GroupTrack } from '@tracking/db';
import { radii } from '@tracking/ui-tokens';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useApp } from '../state/app';
import { trackLines } from '../lib/trackLines';
import { TrailMap, type TrailMapHandle } from './TrailMap';
import { T } from './ui';

/** The activity's own track on a small map that can't be moved, with start and end letters. */
/** `withGroup` (build 87) adds the other riders' lines saved from a group ride, with their names. */
export function TrackMap({ activityId, height = 190, color, withGroup = false }: { activityId: string; height?: number; color?: string; withGroup?: boolean }) {
  const { repos, colors: c } = useApp();
  const map = useRef<TrailMapHandle>(null);
  const [segs, setSegs] = useState<LatLng[][]>([]);
  useEffect(() => {
    repos.activities.segments(activityId).then((s) => setSegs(s.filter((x) => x.length > 1)));
  }, [repos, activityId]);
  const [group, setGroup] = useState<GroupTrack[]>([]);
  useEffect(() => {
    if (!withGroup) return setGroup([]);
    repos.groupTracks.forActivity(activityId).then(setGroup).catch(() => setGroup([]));
  }, [repos, activityId, withGroup]);
  const all = useMemo(() => [...segs.flat(), ...group.flatMap((g) => g.points)], [segs, group]);
  useEffect(() => {
    if (all.length) setTimeout(() => map.current?.fitTo(all, 36), 300);
  }, [all]);
  const own = segs.flat();
  const first = own[0];
  const last = own[own.length - 1];
  return (
    <View style={{ height, borderRadius: radii.md, overflow: 'hidden', backgroundColor: c.surfaceContainer }}>
      {all.length ? (
        <TrailMap
          ref={map}
          still
          showUser={false}
          initialCenter={first}
          initialZoom={13}
          lines={[...group.map((g) => ({ id: `g-${g.id}`, points: g.points, color: g.color, width: 3, opacity: 0.85 })), ...trackLines(segs, color ?? c.tertiary, { id: 't', width: 4, arrows: true })]}
          pins={[
            ...(first ? [{ id: 'a', at: first, color: c.primary, children: <Letter letter="A" color={c.primary} /> }] : []),
            ...(last && own.length > 1 ? [{ id: 'b', at: last, color: c.secondary, children: <Letter letter="B" color={c.secondary} /> }] : []),
          ]}
        />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <T tone="muted">No GPS track</T>
        </View>
      )}
      {group.length ? (
        <View style={{ position: 'absolute', left: 8, bottom: 8, right: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} pointerEvents="none">
          {group.filter((g, i) => group.findIndex((x) => x.rider === g.rider) === i).map((g) => (
            <View key={g.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: c.surface, borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: g.color }} />
              <T v="labelSm">{g.name}</T>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function Letter({ letter, color }: { letter: string; color: string }) {
  return (
    <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: color, borderColor: '#FFFFFF', borderWidth: 2, alignItems: 'center', justifyContent: 'center' }}>
      <T v="labelMd" style={{ color: '#FFFFFF' }}>
        {letter}
      </T>
    </View>
  );
}

