import { spacing } from '@tracking/ui-tokens';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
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
  average = false,
}: {
  values: number[];
  labels: string[];
  format: (v: number) => string;
  color?: string;
  height?: number;
  labelEvery?: number;
  /** Draws a dashed line at the average of the bars, named under the chart. */
  average?: boolean;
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
  const avg = n ? values.reduce((a, b) => a + b, 0) / n : 0;
  const avgY = plotH - (avg / max) * (plotH - 6);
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
            {[0.25, 0.5, 0.75].map((g) => (
              <Line key={g} x1={0} x2={w} y1={plotH - g * (plotH - 6)} y2={plotH - g * (plotH - 6)} stroke={c.outlineVariant} strokeWidth={0.5} opacity={0.6} />
            ))}
            <Line x1={0} x2={w} y1={plotH + 0.5} y2={plotH + 0.5} stroke={c.outlineVariant} strokeWidth={1} />
            {values.map((v, i) => {
              const h = (v / max) * (plotH - 6);
              const x = i * slot + (slot - bw) / 2;
              return <Path key={i} d={barPath(x, plotH - h, bw, h, 4)} fill={fill} opacity={i === chosen ? 1 : 0.5} />;
            })}
            {average && avg > 0 ? <Line x1={0} x2={w} y1={avgY} y2={avgY} stroke={c.onSurfaceVariant} strokeWidth={1.5} strokeDasharray="5 4" /> : null}
          </Svg>
        ) : null}
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row' }}>
          {values.map((v, i) => (
            <Pressable key={i} style={{ flex: 1 }} onPress={() => setSel(i)} accessibilityLabel={`${labels[i] ?? ''}: ${format(v)}`} />
          ))}
        </View>
      </View>
      <View style={{ height: 16 }}>
        {w > 0
          ? labels.map((l, i) => {
              // Counted from the last bar, so the newest bar always has its label and none overlap.
              if ((n - 1 - i) % labelEvery !== 0 || !l) return null;
              const lw = Math.max(slot * labelEvery, 36);
              const left = Math.min(Math.max(0, i * slot + slot / 2 - lw / 2), Math.max(0, w - lw));
              return (
                <T key={i} v="labelSm" tone="muted" numberOfLines={1} style={{ position: 'absolute', left, width: lw, textAlign: 'center' }}>
                  {l}
                </T>
              );
            })
          : null}
      </View>
      {average && avg > 0 ? (
        <T v="bodySm" tone="muted">{`Average ${format(avg)}`}</T>
      ) : null}
    </View>
  );
}

/**
 * Added in build 78: how many activities fall in each distance range, as columns side by side
 * from short to long, each with its count above and its range below. The most common range is
 * picked first; tap a column to read another. Ranges in order read better as columns than as
 * slices, because you see at a glance whether you mostly go short or long.
 */
export function Histogram({
  rows,
  color,
  height = 132,
}: {
  rows: Array<{ key: string; top: string; bottom: string; label: string; value: number }>;
  color?: string;
  height?: number;
}) {
  const { colors: c } = useApp();
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const n = rows.length;
  const total = rows.reduce((a, r) => a + r.value, 0);
  const max = Math.max(1, ...rows.map((r) => r.value));
  const most = rows.reduce((best, r, i) => (r.value > (rows[best]?.value ?? -1) ? i : best), 0);
  const chosen = sel ?? most;
  const fill = color ?? c.primary;
  const countH = 18;
  const plotH = height - countH;
  const gap = 4;
  const slot = n ? w / n : 0;
  const pick = rows[chosen];
  const share = total && pick ? Math.round((pick.value / total) * 100) : 0;
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, flexWrap: 'wrap' }}>
        <T v="titleLg">{`${pick?.value ?? 0} ${pick?.value === 1 ? 'activity' : 'activities'}`}</T>
        <T v="bodySm" tone="muted">{`${pick?.label ?? ''}, ${share}% of ${total}`}</T>
      </View>
      <View style={{ height }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {w > 0 ? (
          <Svg width={w} height={height}>
            {rows.map((r, i) => {
              const h = r.value ? Math.max(4, (r.value / max) * (plotH - 4)) : 0;
              const x = i * slot + gap / 2;
              const bw = slot - gap;
              const on = i === chosen;
              return (
                <G key={r.key}>
                  {/* An empty range still shows where it would be, as a faint band. */}
                  <Path d={barPath(x, countH, bw, plotH, 6)} fill={c.surfaceContainerHigh} opacity={0.7} />
                  <Path d={barPath(x, height - h, bw, h, 6)} fill={fill} opacity={on ? 1 : 0.42} />
                </G>
              );
            })}
            <Line x1={0} x2={w} y1={height - 0.5} y2={height - 0.5} stroke={c.outlineVariant} strokeWidth={1} />
          </Svg>
        ) : null}
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row' }}>
          {rows.map((r, i) => {
            const h = r.value ? Math.max(4, (r.value / max) * (plotH - 4)) : 0;
            return (
              <Pressable
                key={r.key}
                style={{ flex: 1 }}
                onPress={() => setSel(i)}
                accessibilityRole="button"
                accessibilityLabel={`${r.label}: ${r.value} ${r.value === 1 ? 'activity' : 'activities'}`}
                accessibilityState={{ selected: i === chosen }}
              >
                <T v="labelLg" style={{ position: 'absolute', left: 0, right: 0, bottom: h + 2, textAlign: 'center', color: i === chosen ? c.onSurface : c.onSurfaceVariant }}>
                  {String(r.value)}
                </T>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {rows.map((r, i) => (
          <View key={r.key} style={{ flex: 1, alignItems: 'center' }}>
            <T v="labelMd" numberOfLines={1} style={{ color: i === chosen ? c.onSurface : c.onSurfaceVariant }}>
              {r.top}
            </T>
            <T v="labelSm" tone="muted" numberOfLines={1}>
              {r.bottom}
            </T>
          </View>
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
            <Defs>
              <LinearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={stroke} stopOpacity={0.28} />
                <Stop offset="1" stopColor={stroke} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {[0.25, 0.5, 0.75].map((g) => (
              <Line key={g} x1={0} x2={w} y1={pad + g * (height - pad * 2)} y2={pad + g * (height - pad * 2)} stroke={c.outlineVariant} strokeWidth={0.5} opacity={0.6} />
            ))}
            <Line x1={0} x2={w} y1={height - pad} y2={height - pad} stroke={c.outlineVariant} strokeWidth={1} />
            <Line x1={x(chosen)} x2={x(chosen)} y1={pad} y2={height - pad} stroke={c.outlineVariant} strokeWidth={1} />
            {n > 1 ? <Path d={`${d}L${x(n - 1).toFixed(1)},${height - pad}L${x(0).toFixed(1)},${height - pad}Z`} fill="url(#area)" /> : null}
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


/** A tiny line with no axes, for a tile. */
export function Sparkline({ values, color, width = 72, height = 26 }: { values: number[]; color: string; width?: number; height?: number }) {
  const n = values.length;
  if (n < 2) return <View style={{ width, height }} />;
  const max = Math.max(1, ...values);
  const x = (i: number) => (i / (n - 1)) * (width - 4) + 2;
  const y = (v: number) => 2 + (1 - v / max) * (height - 4);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return (
    <Svg width={width} height={height}>
      <Path d={d} stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <Circle cx={x(n - 1)} cy={y(values[n - 1] ?? 0)} r={2.5} fill={color} />
    </Svg>
  );
}

/**
 * Two running totals on one scale: this period as a solid line and the period before as a
 * dashed grey line, with a legend. Tap to read any day.
 */
export function CompareChart({
  now,
  before,
  labels,
  format,
  nowLabel,
  beforeLabel,
  color,
  beforeColor,
  beforeDashed = true,
  height = 150,
}: {
  now: number[];
  before: number[];
  labels: string[];
  format: (v: number) => string;
  nowLabel: string;
  beforeLabel: string;
  color?: string;
  /** Colour of the second line; grey when left out. */
  beforeColor?: string;
  beforeDashed?: boolean;
  height?: number;
}) {
  const { colors: c } = useApp();
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const n = Math.max(now.length, before.length);
  const max = Math.max(1, ...now, ...before);
  const chosen = Math.min(sel ?? now.length - 1, n - 1);
  const stroke = color ?? c.primary;
  const stroke2 = beforeColor ?? c.outline;
  const pad = 6;
  const x = (i: number) => (n <= 1 ? w / 2 : pad + (i / (n - 1)) * (w - pad * 2));
  const y = (v: number) => pad + (1 - v / max) * (height - pad * 2);
  const path = (vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', gap: spacing.md, flexWrap: 'wrap' }}>
        <Legend color={stroke} label={`${nowLabel}: ${format(now[Math.min(chosen, now.length - 1)] ?? 0)}`} />
        <Legend color={stroke2} dashed={beforeDashed} label={`${beforeLabel}: ${format(before[chosen] ?? 0)}`} />
      </View>
      <T v="bodySm" tone="muted">
        {labels[chosen] ?? ''}
      </T>
      <View style={{ height }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {w > 0 && n ? (
          <Svg width={w} height={height}>
            {[0.25, 0.5, 0.75].map((g) => (
              <Line key={g} x1={0} x2={w} y1={pad + g * (height - pad * 2)} y2={pad + g * (height - pad * 2)} stroke={c.outlineVariant} strokeWidth={0.5} opacity={0.6} />
            ))}
            <Line x1={0} x2={w} y1={height - pad} y2={height - pad} stroke={c.outlineVariant} strokeWidth={1} />
            <Line x1={x(chosen)} x2={x(chosen)} y1={pad} y2={height - pad} stroke={c.outlineVariant} strokeWidth={1} />
            <Path d={path(before)} stroke={stroke2} strokeWidth={2} strokeDasharray={beforeDashed ? '5 4' : undefined} fill="none" strokeLinejoin="round" />
            <Path d={path(now)} stroke={stroke} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            {now.length ? <Circle cx={x(Math.min(chosen, now.length - 1))} cy={y(now[Math.min(chosen, now.length - 1)] ?? 0)} r={5} fill={stroke} stroke={c.surfaceContainerLowest} strokeWidth={2} /> : null}
          </Svg>
        ) : null}
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row' }}>
          {Array.from({ length: n }, (_, i) => (
            <Pressable key={i} style={{ flex: 1 }} onPress={() => setSel(i)} accessibilityLabel={`${labels[i] ?? ''}: ${format(now[i] ?? 0)}, before ${format(before[i] ?? 0)}`} />
          ))}
        </View>
      </View>
    </View>
  );
}

function Legend({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Svg width={18} height={8}>
        <Line x1={1} x2={17} y1={4} y2={4} stroke={color} strokeWidth={dashed ? 2 : 3} strokeDasharray={dashed ? '4 3' : undefined} strokeLinecap="round" />
      </Svg>
      <T v="labelMd">{label}</T>
    </View>
  );
}

/** Horizontal bars with a name and a value on each row, longest first if `sort` is set. */
export function HBars({ rows, color }: { rows: Array<{ key: string; label: string; value: number; text: string }>; color?: string }) {
  const { colors: c } = useApp();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <View style={{ gap: spacing.sm }}>
      {rows.map((r) => (
        <View key={r.key} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T v="bodySm">{r.label}</T>
            <T v="labelMd" tone="muted">
              {r.text}
            </T>
          </View>
          <View style={{ height: 10, borderRadius: 5, backgroundColor: c.surfaceContainerHighest, overflow: 'hidden' }}>
            <View style={{ width: `${(r.value / max) * 100}%`, height: 10, borderRadius: 5, backgroundColor: color ?? c.primary }} />
          </View>
        </View>
      ))}
    </View>
  );
}

/**
 * A soft diagonal wash behind a card's content, in one colour. It measures the card first and
 * draws at that exact size, so it always fills the card however tall the content grows.
 */
export function GradientBackdrop({ color, radius = 16 }: { color: string; radius?: number }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderRadius: radius, backgroundColor: color, overflow: 'hidden' }}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {size ? (
        <Svg width={size.w} height={size.h}>
          <Defs>
            <LinearGradient id="wash" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.12} />
              <Stop offset="1" stopColor="#000000" stopOpacity={0.12} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={size.w} height={size.h} fill="url(#wash)" />
          <Circle cx={size.w - 30} cy={-10} r={size.h * 0.55} fill="#FFFFFF" opacity={0.06} />
        </Svg>
      ) : null}
    </View>
  );
}
