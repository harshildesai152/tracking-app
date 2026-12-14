import { bboxOf, type LatLng } from '@tracking/core';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useApp } from '../state/app';
import type { MapLine, MapPin } from './TrailMap';
import { Icon, T } from './ui';

/**
 * The lines and pins of a map drawn on a plain background, used when the map itself can't load
 * (no internet and no offline map for the area), so the track still shows.
 */
export function TrackSketch({ lines, pins }: { lines: readonly MapLine[]; pins: readonly MapPin[] }) {
  const { colors: c } = useApp();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const pts: LatLng[] = [...lines.flatMap((l) => l.points), ...pins.map((p) => p.at)];
  const b = pts.length ? bboxOf(pts) : null;
  let path: ((l: MapLine) => string) | null = null;
  let at: ((p: LatLng) => [number, number]) | null = null;
  if (size && b) {
    const pad = 28;
    const midLat = ((b.north + b.south) / 2) * (Math.PI / 180);
    const kx = Math.cos(midLat);
    const spanX = Math.max((b.east - b.west) * kx, 1e-6);
    const spanY = Math.max(b.north - b.south, 1e-6);
    const scale = Math.min((size.w - pad * 2) / spanX, (size.h - pad * 2) / spanY);
    const ox = (size.w - spanX * scale) / 2;
    const oy = (size.h - spanY * scale) / 2;
    at = (p) => [ox + (p.lon - b.west) * kx * scale, oy + (b.north - p.lat) * scale];
    const toXY = at;
    path = (l) =>
      l.points
        .map((p, i) => {
          const [x, y] = toXY(p);
          return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
  }
  return (
    <View style={{ flex: 1, backgroundColor: c.surfaceContainer }} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {size && path && at ? (
        <Svg width={size.w} height={size.h}>
          {lines
            .filter((l) => l.points.length > 1)
            .map((l) => (
              <Path
                key={l.id}
                d={path!(l)}
                stroke={l.color}
                strokeWidth={l.width ?? 5}
                strokeOpacity={l.opacity ?? 1}
                strokeLinejoin="round"
                strokeLinecap="round"
                fill="none"
                {...(l.dashed ? { strokeDasharray: '6 6' } : {})}
              />
            ))}
          {pins.map((p) => {
            const [x, y] = at!(p.at);
            return <Circle key={p.id} cx={x} cy={y} r={(p.size ?? 18) / 2} fill={p.hollow ? '#FFFFFF' : p.color} stroke={p.hollow ? p.color : '#FFFFFF'} strokeWidth={3} />;
          })}
        </Svg>
      ) : null}
      <View style={{ position: 'absolute', left: 8, bottom: 8, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: c.surfaceContainerLowest }}>
        <Icon name="cloud-off" size={14} color={c.onSurfaceVariant} />
        <T v="labelSm" tone="muted">
          Map didn't load, showing the track only
        </T>
      </View>
    </View>
  );
}
