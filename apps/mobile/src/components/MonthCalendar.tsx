import { monthGrid } from '@tracking/core';
import { spacing } from '@tracking/ui-tokens';
import { Pressable, StyleSheet, View } from 'react-native';
import { useApp } from '../state/app';
import { Icon, IconButton, T } from './ui';

export interface DayLook {
  /** Filled circle colour, or undefined for none. */
  fill?: string;
  /** Text colour on the fill. */
  text?: string;
  /** Ring colour, such as for today. */
  ring?: string;
  /** A small dot under the number, such as for a day with an activity. */
  dot?: string;
  /** Shaded band behind the day, for a chosen range. */
  band?: string;
  /** Words read out by screen readers after the date. */
  label?: string;
}

const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** A month of days, Monday first, with arrows to move between months. */
export function MonthCalendar({
  month,
  onMonth,
  look,
  onPress,
  min,
  max,
}: {
  /** Any day in the month to show, YYYY-MM-DD. */
  month: string;
  onMonth: (month: string) => void;
  look: (day: string) => DayLook;
  onPress?: (day: string) => void;
  /** Days before `min` or after `max` are greyed out and can't be pressed. */
  min?: string;
  max?: string;
}) {
  const { colors: c } = useApp();
  const first = `${month.slice(0, 7)}-01`;
  const shift = (n: number) => {
    const y = Number(first.slice(0, 4));
    const m = Number(first.slice(5, 7)) - 1 + n;
    const d = new Date(Date.UTC(y, m, 1));
    onMonth(d.toISOString().slice(0, 10));
  };
  const title = new Date(`${first}T12:00:00`).toLocaleDateString([], { month: 'long', year: 'numeric' });
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <IconButton icon="chevron-left" label="Previous month" onPress={() => shift(-1)} size={36} />
        <T v="titleMd" style={{ flex: 1, textAlign: 'center' }}>
          {title}
        </T>
        <IconButton icon="chevron-right" label="Next month" onPress={() => shift(1)} size={36} />
      </View>
      <View style={st.row}>
        {WEEK.map((w, i) => (
          <T key={i} v="labelSm" tone="muted" style={st.head}>
            {w}
          </T>
        ))}
      </View>
      {monthGrid(first).map((week, wi) => (
        <View key={wi} style={st.row}>
          {week.map((d, i) => {
            if (!d) return <View key={i} style={st.cell} />;
            const out = (min && d < min) || (max && d > max);
            const l = look(d);
            return (
              <View key={d} style={[st.cell, l.band ? { backgroundColor: l.band } : null]}>
                <Pressable
                  disabled={!onPress || !!out}
                  onPress={() => onPress?.(d)}
                  accessibilityRole="button"
                  accessibilityLabel={`${new Date(`${d}T12:00:00`).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}${l.label ? `, ${l.label}` : ''}`}
                  style={[st.day, { backgroundColor: l.fill ?? 'transparent', borderColor: l.ring ?? 'transparent' }]}
                >
                  <T v="labelLg" style={{ color: out ? c.outlineVariant : (l.text ?? c.onSurface) }}>
                    {String(Number(d.slice(8)))}
                  </T>
                </Pressable>
                <View style={[st.dot, { backgroundColor: l.dot ?? 'transparent' }]} />
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** A row explaining the calendar's marks. */
export function CalendarKey({ items }: { items: Array<{ color: string; label: string; ring?: boolean; icon?: 'check' }> }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
      {items.map((k) => (
        <View key={k.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: k.ring ? 'transparent' : k.color, borderColor: k.color, borderWidth: k.ring ? 2 : 0, alignItems: 'center', justifyContent: 'center' }}>
            {k.icon ? <Icon name={k.icon} size={10} color="#FFFFFF" /> : null}
          </View>
          <T v="bodySm" tone="muted">
            {k.label}
          </T>
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row' },
  head: { flex: 1, textAlign: 'center' },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 2 },
  day: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 1 },
});
