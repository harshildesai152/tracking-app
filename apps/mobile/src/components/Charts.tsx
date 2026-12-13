import { spacing } from '@tracking/ui-tokens';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';
import { useApp } from '../state/app';
import { T } from './ui';

/** Categorical colours for charts (validated for colour-blind separation), light and dark. */
export const CHART_COLORS = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
};

export function useChartColors(): string[] {
  const { dark } = useApp();
  return dark ? CHART_COLORS.dark : CHART_COLORS.light;
}

/** A rounded-top bar from the baseline. */
function barPath(x: number, y: number, w: number, h: number, r: number): string {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

/**
 * Vertical bars, one per period. Tap a bar to see its value; the latest one is selected first.
 * One series only, so no legend: the title says what it is.
 */
export function BarChart({
  values,
  labels,
  format,
  color,
  height = 150,
  labelEvery = 1,
}: {
  values: number[];
  labels: string[];
  format: (v: number) => string;
  color?: string;
  height?: number;
  labelEvery?: number;
}) {
  const { colors: c } = useApp();
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const n = values.length;
  const max = Math.max(1, ...values);
  const chosen = sel ?? n - 1;
  const fill = color ?? c.primary;
  const plotH = height - 4;
  const slot = n ? w / n : 0;
  const bw = Math.max(3, Math.min(28, slot * 0.62));
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
        <T v="titleMd">{n ? format(values[chosen] ?? 0) : '–'}</T>
        <T v="bodySm" tone="muted">
          {labels[chosen] ?? ''}
        </T>
      </View>
      <View style={{ height }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {w > 0 ? (
          <Svg width={w} height={height}>
            <Line x1={0} x2={w} y1={plotH + 0.5} y2={plotH + 0.5} stroke={c.outlineVariant} strokeWidth={1} />
            {values.map((v, i) => {
              const h = (v / max) * (plotH - 6);
              const x = i * slot + (slot - bw) / 2;
              return <Path key={i} d={barPath(x, plotH - h, bw, h, 4)} fill={fill} opacity={i === chosen ? 1 : 0.55} />;
            })}
          </Svg>
        ) : null}
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row' }}>
          {values.map((v, i) => (
            <Pressable key={i} style={{ flex: 1 }} onPress={() => setSel(i)} accessibilityLabel={`${labels[i] ?? ''}: ${format(v)}`} />
          ))}
        </View>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {labels.map((l, i) => (
          <T key={i} v="labelSm" tone="muted" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>
            {i % labelEvery === 0 || i === n - 1 ? l : ''}
          </T>
        ))}
      </View>
    </View>
  );
}

/** A line over time with a dot on the last point and a tap to read any point. */
export function LineChart({ values, labels, format, color, height = 130 }: { values: number[]; labels: string[]; format: (v: number) => string; color?: string; height?: number }) {
  const { colors: c } = useApp();
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const n = values.length;
  const max = Math.max(1, ...values);
  const chosen = sel ?? n - 1;
  const stroke = color ?? c.primary;
  const pad = 6;
  const x = (i: number) => (n <= 1 ? w / 2 : pad + (i / (n - 1)) * (w - pad * 2));
  const y = (v: number) => pad + (1 - v / max) * (height - pad * 2);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
        <T v="titleMd">{n ? format(values[chosen] ?? 0) : '–'}</T>
        <T v="bodySm" tone="muted">
          {labels[chosen] ?? ''}
        </T>
      </View>
      <View style={{ height }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {w > 0 && n ? (
          <Svg width={w} height={height}>
            <Line x1={0} x2={w} y1={height - pad} y2={height - pad} stroke={c.outlineVariant} strokeWidth={1} />
            <Line x1={x(chosen)} x2={x(chosen)} y1={pad} y2={height - pad} stroke={c.outlineVariant} strokeWidth={1} />
            <Path d={d} stroke={stroke} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            <Circle cx={x(chosen)} cy={y(values[chosen] ?? 0)} r={5} fill={stroke} stroke={c.surfaceContainerLowest} strokeWidth={2} />
          </Svg>
        ) : null}
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row' }}>
          {values.map((v, i) => (
            <Pressable key={i} style={{ flex: 1 }} onPress={() => setSel(i)} accessibilityLabel={`${labels[i] ?? ''}: ${format(v)}`} />
          ))}
        </View>
      </View>
    </View>
  );
}

/** A progress ring with anything in the middle. */
export function Ring({ fraction, size = 132, stroke = 12, color, children }: { fraction: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const { colors: c } = useApp();
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fraction));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.surfaceContainerHighest} strokeWidth={stroke} fill="none" />
          {f > 0 ? (
            <Circle cx={size / 2} cy={size / 2} r={r} stroke={color ?? c.primary} strokeWidth={stroke} fill="none" strokeDasharray={`${len * f} ${len}`} strokeLinecap="round" />
          ) : null}
        </G>
      </Svg>
      {children}
    </View>
  );
}

/** A donut of shares with a legend that names each slice and its value. */
export function Donut({ parts, size = 140, format }: { parts: Array<{ key: string; label: string; value: number; color: string }>; size?: number; format: (v: number) => string }) {
  const { colors: c } = useApp();
  const total = parts.reduce((s, p) => s + p.value, 0);
  const stroke = 22;
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  let acc = 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <Svg width={size} height={size}>
        <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.surfaceContainerHighest} strokeWidth={stroke} fill="none" />
          {total > 0
            ? parts.map((p) => {
                const seg = (p.value / total) * len;
                // A 2 px gap between slices, so neighbours never touch.
                const el = (
                  <Circle key={p.key} cx={size / 2} cy={size / 2} r={r} stroke={p.color} strokeWidth={stroke} fill="none" strokeDasharray={`${Math.max(0, seg - 2)} ${len}`} strokeDashoffset={-acc} />
                );
                acc += seg;
                return el;
              })
            : null}
        </G>
      </Svg>
      <View style={{ flex: 1, gap: 6 }}>
        {parts.map((p) => (
          <View key={p.key} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.color }} />
            <T v="bodySm" style={{ flex: 1 }} numberOfLines={1}>
              {p.label}
            </T>
            <T v="labelMd" tone="muted">
              {`${format(p.value)} • ${total ? Math.round((p.value / total) * 100) : 0}%`}
            </T>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * A calendar of days as small squares, one column per week (Monday at the top),
 * darker for more. Tap a day to read it.
 */
export function Heatmap({ days, values, format, color }: { days: string[]; values: number[]; format: (day: string, v: number) => string; color?: string }) {
  const { colors: c } = useApp();
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1, ...values);
  const hue = color ?? c.primary;
  // Pad the start so the first column begins on a Monday.
  const first = days[0] ? (new Date(`${days[0]}T00:00:00Z`).getUTCDay() + 6) % 7 : 0;
  const cells: Array<number | null> = [...new Array<null>(first).fill(null), ...days.map((_, i) => i)];
  const weeks: Array<Array<number | null>> = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return (
    <View style={{ gap: spacing.xs }}>
      <T v="bodySm" tone="muted">
        {sel != null && days[sel] ? format(days[sel]!, values[sel] ?? 0) : 'Tap a day to see it.'}
      </T>
      <View style={{ flexDirection: 'row', gap: 3 }}>
        {weeks.map((wk, wi) => (
          <View key={wi} style={{ flex: 1, gap: 3 }}>
            {Array.from({ length: 7 }, (_, di) => {
              const i = wk[di];
              if (i == null) return <View key={di} style={{ aspectRatio: 1 }} />;
              const v = values[i] ?? 0;
              const level = v <= 0 ? 0 : 0.25 + 0.75 * (v / max);
              return (
                <Pressable
                  key={di}
                  onPress={() => setSel(i)}
                  accessibilityLabel={format(days[i]!, v)}
                  style={{
                    aspectRatio: 1,
                    borderRadius: 3,
                    backgroundColor: level ? hue : c.surfaceContainerHighest,
                    opacity: level || 1,
                    borderWidth: sel === i ? 2 : 0,
                    borderColor: c.onSurface,
                  }}
                />
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

/** A thin progress bar. */
export function ProgressBar({ fraction, color }: { fraction: number; color?: string }) {
  const { colors: c } = useApp();
  return (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: c.surfaceContainerHighest, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(1, fraction)) * 100}%`, height: 8, borderRadius: 4, backgroundColor: color ?? c.primary }} />
    </View>
  );
}

