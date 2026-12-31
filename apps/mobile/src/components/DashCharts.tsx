import { spacing } from '@tracking/ui-tokens';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { useApp } from '../state/app';
import { T } from './ui';

/** A number that counts up from 0 to `to` when the page opens, for charts that fill in. */
function useCountUp(to: number, ms = 900) {
  const v = useRef(new Animated.Value(0)).current;
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = v.addListener(({ value }) => setN(value));
    Animated.timing(v, { toValue: to, duration: ms, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => v.removeListener(id);
  }, [to, ms, v]);
  return n;
}

const GREEN = '#4ADE80';

/**
 * A half-circle of ticks for the week's distance. Ticks up to the share done light up green,
 * one by one, when the page opens.
 */
export function ArcGauge({ fraction, size = 260, ticks = 44, dimColor, children }: { fraction: number; size?: number; ticks?: number; dimColor?: string; children?: React.ReactNode }) {
  const { dark } = useApp();
  const lit = useCountUp(Math.round(Math.max(0, Math.min(1, fraction)) * ticks));
  const cx = size / 2;
  const cy = size / 2;
  const r1 = size / 2 - 6;
  const r2 = r1 - 22;
  const h = size / 2 + 12;
  const dim = dimColor ?? (dark ? 'rgba(255,255,255,0.14)' : 'rgba(10,26,16,0.14)');
  return (
    <View style={{ width: size, height: h, alignItems: 'center', justifyContent: 'flex-end' }}>
      <Svg width={size} height={h} style={{ position: 'absolute', top: 0 }}>
        {Array.from({ length: ticks }, (_, i) => {
          // From the left end (180°) over the top to the right end (360°).
          const a = Math.PI + (i / (ticks - 1)) * Math.PI;
          const on = i < lit;
          const long = i % 4 === 0;
          const ri = long ? r2 - 4 : r2;
          return <Line key={i} x1={cx + Math.cos(a) * ri} y1={cy + Math.sin(a) * ri} x2={cx + Math.cos(a) * r1} y2={cy + Math.sin(a) * r1} stroke={on ? GREEN : dim} strokeWidth={long ? 3.5 : 2.5} strokeLinecap="round" />;
        })}
      </Svg>
      <View style={{ alignItems: 'center', paddingBottom: 4 }}>{children}</View>
    </View>
  );
}

/** A small grid of dots for steps: one dot for each share of the day's goal, filling in order. */
export function DotMatrix({ fraction, cols = 4, rows = 5, dot = 7, gap = 4 }: { fraction: number; cols?: number; rows?: number; dot?: number; gap?: number }) {
  const { dark } = useApp();
  const total = cols * rows;
  const lit = useCountUp(Math.round(Math.max(0, Math.min(1, fraction)) * total));
  const dim = dark ? 'rgba(255,255,255,0.14)' : 'rgba(10,26,16,0.14)';
  return (
    <View style={{ width: cols * dot + (cols - 1) * gap, flexDirection: 'row', flexWrap: 'wrap', gap }}>
      {Array.from({ length: total }, (_, i) => {
        // Fill from the bottom row up, like a glass filling.
        const row = rows - 1 - Math.floor(i / cols);
        const idx = row * cols + (i % cols);
        const on = total - 1 - idx < lit;
        return <View key={i} style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: on ? GREEN : dim }} />;
      })}
    </View>
  );
}

/** A thin ring that fills when the page opens, for calories. */
export function MiniRing({ fraction, size = 44, stroke = 6 }: { fraction: number; size?: number; stroke?: number }) {
  const { dark } = useApp();
  const f = useCountUp(Math.max(0, Math.min(1, fraction)) * 1000) / 1000;
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  return (
    <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={dark ? 'rgba(255,255,255,0.14)' : 'rgba(10,26,16,0.14)'} strokeWidth={stroke} fill="none" />
      {f > 0.005 ? <Circle cx={size / 2} cy={size / 2} r={r} stroke={GREEN} strokeWidth={stroke} fill="none" strokeDasharray={`${len * f} ${len}`} strokeLinecap="round" /> : null}
    </Svg>
  );
}

/**
 * Daily distance as columns of dots, one column a day. The best day is dark green; today has
 * a ring. Values sit on top and day letters under each column.
 */
export function DotBars({ days, ink, soft, format }: { days: Array<{ label: string; value: number; today?: boolean }>; ink: string; soft: string; format: (v: number) => string }) {
  const max = Math.max(...days.map((d) => d.value), 0);
  const levels = 8;
  const grow = useCountUp(1000, 800) / 1000;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {days.map((d, i) => {
        const filled = max > 0 ? Math.round((d.value / max) * levels * grow) : 0;
        const best = max > 0 && d.value === max;
        return (
          <View key={i} style={{ alignItems: 'center', gap: 4 }} accessible accessibilityLabel={`${d.label}: ${format(d.value)}`}>
            <T v="labelSm" style={{ color: best ? ink : soft }}>
              {d.value ? format(d.value) : '0'}
            </T>
            <View style={{ gap: 3 }}>
              {Array.from({ length: levels }, (_, k) => {
                const on = levels - k <= filled;
                return (
                  <View key={k} style={{ flexDirection: 'row', gap: 3 }}>
                    {[0, 1].map((j) => (
                      <View key={j} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: on ? (best ? '#0B6B33' : '#22C55E') : 'rgba(10,26,16,0.10)' }} />
                    ))}
                  </View>
                );
              })}
            </View>
            <View style={{ paddingHorizontal: 5, paddingVertical: 1, borderRadius: 8, borderWidth: d.today ? 1 : 0, borderColor: ink }}>
              <T v="labelSm" style={{ color: d.today ? ink : soft }}>
                {d.label}
              </T>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/**
 * The month as a calendar of rounded squares, greener for days with more distance, so a good
 * month is easy to see at a glance. Today has a dark square.
 */
export function MonthHeat({ year, month, values, today, ink, soft }: { year: number; month: number; values: Map<number, number>; today: number | null; ink: string; soft: string }) {
  const first = new Date(year, month, 1);
  const days = new Date(year, month + 1, 0).getDate();
  // Weeks start on Monday.
  const lead = (first.getDay() + 6) % 7;
  const max = Math.max(0, ...values.values());
  const cells: Array<number | null> = [...Array.from({ length: lead }, () => null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const shade = (v: number) => {
    if (!v || !max) return 'rgba(10,26,16,0.06)';
    const k = v / max;
    return k > 0.75 ? '#16A34A' : k > 0.45 ? '#4ADE80' : k > 0.2 ? '#86EFAC' : '#BBF7D0';
  };
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row' }}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <T key={i} v="labelSm" style={{ flex: 1, textAlign: 'center', color: soft }}>
            {d}
          </T>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, w) => (
        <View key={w} style={{ flexDirection: 'row', gap: 6 }}>
          {cells.slice(w * 7, w * 7 + 7).map((d, i) => {
            const v = d ? values.get(d) ?? 0 : 0;
            const isToday = d != null && d === today;
            return (
              <View key={i} style={{ flex: 1, aspectRatio: 1, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: d == null ? 'transparent' : isToday ? '#0A1A10' : shade(v) }}>
                {d != null ? (
                  <T v="labelSm" style={{ color: isToday ? '#FFFFFF' : v && v / (max || 1) > 0.45 ? '#04140A' : ink }}>
                    {String(d)}
                  </T>
                ) : null}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export const dashSpacing = spacing.xl;
