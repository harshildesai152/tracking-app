import type { Breakdown } from '@tracking/providers';
import { radii, spacing } from '@tracking/ui-tokens';
import { StyleSheet, View } from 'react-native';
import { useApp } from '../state/app';
import { T } from './ui';

/** Stacked bar and legend for surface or way type shares. */
export function SurfaceBar({ items }: { items: Breakdown[] }) {
  const { colors: c } = useApp();
  const palette = [c.primary, c.secondary, c.tertiary, c.outline, c.primaryContainer, c.secondaryContainer];
  const shown = items.filter((i) => i.percent >= 1).slice(0, 6);
  if (!shown.length) return null;
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={[s.bar, { backgroundColor: c.surfaceContainerHigh }]}>
        {shown.map((it, i) => (
          <View key={it.label} style={{ flex: it.percent, backgroundColor: palette[i % palette.length] }} />
        ))}
      </View>
      <View style={s.legend}>
        {shown.map((it, i) => (
          <View key={it.label} style={s.item}>
            <View style={[s.dot, { backgroundColor: palette[i % palette.length] }]} />
            <T v="labelMd">
              {it.label} {Math.round(it.percent)}%
            </T>
          </View>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', height: 10, borderRadius: radii.full, overflow: 'hidden' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
