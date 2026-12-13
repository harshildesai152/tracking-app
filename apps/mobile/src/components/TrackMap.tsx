import type { LatLng } from '@tracking/core';
import { radii } from '@tracking/ui-tokens';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useApp } from '../state/app';
import { trackLines } from '../lib/trackLines';
import { TrailMap, type TrailMapHandle } from './TrailMap';
import { T } from './ui';

/** The activity's own track on a small map that can't be moved, with start and end letters. */
export function TrackMap({ activityId, height = 190, color }: { activityId: string; height?: number; color?: string }) {
  const { repos, colors: c } = useApp();
  const map = useRef<TrailMapHandle>(null);
  const [segs, setSegs] = useState<LatLng[][]>([]);
  useEffect(() => {
    repos.activities.segments(activityId).then((s) => setSegs(s.filter((x) => x.length > 1)));
  }, [repos, activityId]);
  const all = useMemo(() => segs.flat(), [segs]);
  useEffect(() => {
    if (all.length) setTimeout(() => map.current?.fitTo(all, 36), 300);
  }, [all]);
  const first = all[0];
  const last = all[all.length - 1];
  return (
    <View style={{ height, borderRadius: radii.md, overflow: 'hidden', backgroundColor: c.surfaceContainer }}>
      {all.length ? (
        <TrailMap
          ref={map}
          still
          showUser={false}
          initialCenter={first}
          initialZoom={13}
          lines={trackLines(segs, color ?? c.tertiary, { id: 't', width: 4, arrows: true })}
          pins={[
            ...(first ? [{ id: 'a', at: first, color: c.primary, children: <Letter letter="A" color={c.primary} /> }] : []),
            ...(last && all.length > 1 ? [{ id: 'b', at: last, color: c.secondary, children: <Letter letter="B" color={c.secondary} /> }] : []),
          ]}
        />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <T tone="muted">No GPS track</T>
        </View>
      )}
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

