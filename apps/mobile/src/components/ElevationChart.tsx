import { elevationProfile, type TrackPoint } from '@tracking/core';
import { radii, spacing } from '@tracking/ui-tokens';
import { useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { useColors } from '../state/app';
import { T } from './ui';

/** Filled elevation profile. `marker` is a distance along the route to highlight, such as your position. */
export function ElevationChart({ points, height = 96, marker, emptyText = 'No elevation data for this route.' }: { points: readonly TrackPoint[]; height?: number; marker?: number; emptyText?: string }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const profile = useMemo(() => elevationProfile(points), [points]);
  const shape = useMemo(() => {
    if (profile.length < 2 || width === 0) return null;
    const total = profile[profile.length - 1]!.distance || 1;
    let min = Infinity;
    let max = -Infinity;
    for (const p of profile) {
      min = Math.min(min, p.ele);
      max = Math.max(max, p.ele);
    }
    const span = Math.max(max - min, 20);
    const pad = 6;
    const h = height - spacing.sm * 2;
    const x = (d: number) => (d / total) * width;
    const y = (e: number) => pad + (1 - (e - min) / span) * (h - pad * 2);
    // Keep the path small: at most one point per pixel.
    const step = Math.max(1, Math.floor(profile.length / width));
    let line = '';
    for (let i = 0; i < profile.length; i += step) {
      const p = profile[i]!;
      line += `${i === 0 ? 'M' : 'L'}${x(p.distance).toFixed(1)} ${y(p.ele).toFixed(1)} `;
    }
    const last = profile[profile.length - 1]!;
    line += `L${x(last.distance).toFixed(1)} ${y(last.ele).toFixed(1)}`;
    const fill = `${line} L${width} ${h} L0 ${h} Z`;
    let mark: { x: number; y: number } | null = null;
    if (marker !== undefined) {
      const near = profile.reduce((a, b) => (Math.abs(b.distance - marker) < Math.abs(a.distance - marker) ? b : a));
      mark = { x: x(near.distance), y: y(near.ele) };
    }
    return { line, fill, h, mark };
  }, [profile, width, height, marker]);

  return (
    <View
      style={[s.box, { height, backgroundColor: c.surfaceContainerLow, borderColor: c.outlineVariant }]}
      onLayout={(e: LayoutChangeEvent) => setWidth(Math.max(0, e.nativeEvent.layout.width - spacing.sm * 2))}
      accessibilityLabel="Elevation profile"
    >
      {profile.length < 2 ? (
        <T v="bodySm" tone="muted">
          {emptyText}
        </T>
      ) : shape ? (
        <Svg width={width} height={shape.h}>
          <Defs>
            <LinearGradient id="elev" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={c.primaryContainer} stopOpacity={0.35} />
              <Stop offset="1" stopColor={c.primaryContainer} stopOpacity={0.04} />
            </LinearGradient>
          </Defs>
          <Path d={shape.fill} fill="url(#elev)" />
          <Path d={shape.line} stroke={c.primary} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          {shape.mark ? (
            <>
              <Line x1={shape.mark.x} x2={shape.mark.x} y1={0} y2={shape.h} stroke={c.secondary} strokeWidth={1} strokeDasharray="3 3" />
              <Circle cx={shape.mark.x} cy={shape.mark.y} r={5} fill={c.secondary} stroke="#FFFFFF" strokeWidth={2} />
            </>
          ) : null}
        </Svg>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  box: { borderRadius: radii.md, borderWidth: StyleSheet.hairlineWidth, padding: spacing.sm, justifyContent: 'center' },
});
