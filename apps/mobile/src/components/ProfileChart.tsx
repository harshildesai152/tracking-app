import { radii, spacing } from '@tracking/ui-tokens';
import { useMemo, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { useColors } from '../state/app';
import { T } from './ui';

const LEFT = 44;
const BOTTOM = 18;
const TOP = 8;

/**
 * A line chart of real recorded values (elevation, pace or speed) along distance or time.
 * Drag across it to move the cursor; `onScrub` gets the index of the nearest point so the
 * map can show where that is. Missing values (no elevation, stopped) leave a gap.
 */
export function ProfileChart({
  xs,
  ys,
  height = 150,
  color,
  fill = true,
  yFormat,
  xFormat,
  minSpan = 1,
  cursor,
  onScrub,
  emptyText,
  label,
}: {
  xs: readonly number[];
  ys: ReadonlyArray<number | undefined>;
  height?: number;
  color?: string;
  fill?: boolean;
  yFormat: (v: number) => string;
  xFormat: (v: number) => string;
  /** Smallest range shown on the y axis, so a flat line does not look like a cliff. */
  minSpan?: number;
  cursor?: number | null;
  onScrub?: (index: number) => void;
  emptyText: string;
  /** Read out by screen readers. */
  label: string;
}) {
  const c = useColors();
  const stroke = color ?? c.primary;
  const [width, setWidth] = useState(0);
  const valid = useMemo(() => ys.filter((v): v is number => v !== undefined && Number.isFinite(v)), [ys]);

  const shape = useMemo(() => {
    if (valid.length < 2 || width <= LEFT + 10 || xs.length < 2) return null;
    const w = width - LEFT;
    const h = height - BOTTOM - TOP;
    const x0 = xs[0]!;
    const x1 = xs[xs.length - 1]!;
    const xSpan = x1 - x0 || 1;
    let min = Infinity;
    let max = -Infinity;
    for (const v of valid) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
    if (max - min < minSpan) {
      const mid = (max + min) / 2;
      min = mid - minSpan / 2;
      max = mid + minSpan / 2;
    }
    const pad = (max - min) * 0.08;
    min -= pad;
    max += pad;
    const px = (x: number) => LEFT + ((x - x0) / xSpan) * w;
    const py = (y: number) => TOP + (1 - (y - min) / (max - min)) * h;
    // At most about two points per pixel keeps the path light on long recordings.
    const step = Math.max(1, Math.floor(xs.length / (w * 2)));
    let line = '';
    let area = '';
    let open = false;
    let runStart = 0;
    let lastX = 0;
    const closeRun = () => {
      if (open) area += `L${lastX.toFixed(1)} ${TOP + h} L${runStart.toFixed(1)} ${TOP + h} Z `;
      open = false;
    };
    for (let i = 0; i < xs.length; i += step) {
      const v = ys[i];
      if (v === undefined || !Number.isFinite(v)) {
        closeRun();
        continue;
      }
      const X = px(xs[i]!);
      const Y = py(v);
      if (!open) {
        line += `M${X.toFixed(1)} ${Y.toFixed(1)} `;
        area += `M${X.toFixed(1)} ${TOP + h} L${X.toFixed(1)} ${Y.toFixed(1)} `;
        runStart = X;
        open = true;
      } else {
        line += `L${X.toFixed(1)} ${Y.toFixed(1)} `;
        area += `L${X.toFixed(1)} ${Y.toFixed(1)} `;
      }
      lastX = X;
    }
    closeRun();
    return { line, area, px, py, min, max, x0, x1, w, h };
  }, [xs, ys, valid, width, height, minSpan]);

  const pick = (e: GestureResponderEvent) => {
    if (!shape || !onScrub) return;
    const x = Math.min(Math.max(e.nativeEvent.locationX - spacing.sm - LEFT, 0), shape.w);
    const target = shape.x0 + (x / shape.w) * (shape.x1 - shape.x0);
    let lo = 0;
    let hi = xs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (xs[mid]! < target) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && Math.abs(xs[lo - 1]! - target) < Math.abs(xs[lo]! - target)) lo--;
    onScrub(lo);
  };

  const cur = shape && cursor != null && cursor >= 0 && cursor < xs.length ? cursor : null;
  const curY = cur != null ? ys[cur] : undefined;
  const textColor = c.onSurfaceVariant;

  return (
    <View
      style={[st.box, { height, backgroundColor: c.surfaceContainerLow, borderColor: c.outlineVariant }]}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width - spacing.sm * 2)}
      accessibilityLabel={label}
      onStartShouldSetResponder={() => !!onScrub && !!shape}
      onMoveShouldSetResponder={() => !!onScrub && !!shape}
      onResponderTerminationRequest={() => false}
      onResponderGrant={pick}
      onResponderMove={pick}
    >
      {!shape ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <T v="bodySm" tone="muted" style={{ textAlign: 'center' }}>
            {valid.length < 2 ? emptyText : ' '}
          </T>
        </View>
      ) : (
        <Svg width={width} height={height - spacing.sm * 2} pointerEvents="none">
          <Defs>
            <LinearGradient id="pc-fill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={stroke} stopOpacity={0.3} />
              <Stop offset="1" stopColor={stroke} stopOpacity={0.03} />
            </LinearGradient>
          </Defs>
          {[0, 0.5, 1].map((f) => {
            const v = shape.min + (shape.max - shape.min) * (1 - f);
            const y = TOP + shape.h * f;
            return (
              <SvgText key={`y${f}`} x={LEFT - 6} y={y + 4} fontSize={10} fill={textColor} textAnchor="end">
                {yFormat(v)}
              </SvgText>
            );
          })}
          {[0, 0.5, 1].map((f) => (
            <Line key={`g${f}`} x1={LEFT} x2={LEFT + shape.w} y1={TOP + shape.h * f} y2={TOP + shape.h * f} stroke={c.outlineVariant} strokeWidth={StyleSheet.hairlineWidth} />
          ))}
          {[0, 0.5, 1].map((f) => (
            <SvgText
              key={`x${f}`}
              x={LEFT + shape.w * f}
              y={TOP + shape.h + 14}
              fontSize={10}
              fill={textColor}
              textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}
            >
              {xFormat(shape.x0 + (shape.x1 - shape.x0) * f)}
            </SvgText>
          ))}
          {fill ? <Path d={shape.area} fill="url(#pc-fill)" /> : null}
          <Path d={shape.line} stroke={stroke} strokeWidth={2.2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          {cur != null ? (
            <>
              <Line x1={shape.px(xs[cur]!)} x2={shape.px(xs[cur]!)} y1={TOP} y2={TOP + shape.h} stroke={c.onSurface} strokeWidth={1} strokeDasharray="3 3" />
              {curY !== undefined && Number.isFinite(curY) ? (
                <Circle cx={shape.px(xs[cur]!)} cy={shape.py(curY)} r={5} fill={stroke} stroke="#FFFFFF" strokeWidth={2} />
              ) : null}
            </>
          ) : null}
        </Svg>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  box: { borderRadius: radii.md, borderWidth: StyleSheet.hairlineWidth, padding: spacing.sm, justifyContent: 'center' },
});
