import { activeFilterCount, DEFAULT_FILTER, SORT_LABEL, type LengthBand, type ListFilter, type SortKey, type WhenBand } from '@tracking/core';
import { radii, spacing } from '@tracking/ui-tokens';
import { useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFormat } from '../lib/format';
import { RECORD_SPORTS, SPORT_INFO } from '../lib/sports';
import { useApp } from '../state/app';
import { Button, Chip, T } from './ui';
import { useModalAnim } from './motion';

const SORTS: SortKey[] = ['newest', 'oldest', 'longest', 'shortest', 'climb', 'name'];
const WHENS: Array<{ key: WhenBand; label: string }> = [
  { key: 'any', label: 'Any time' },
  { key: 'week', label: 'Last 7 days' },
  { key: 'month', label: 'Last 30 days' },
  { key: 'year', label: 'Last year' },
];

/**
 * One button with the shown count that opens a sheet to pick sport, kind, length, date and order.
 * `kinds` adds an extra row, such as where a route came from.
 */
export function FilterBar({
  value,
  onChange,
  shown,
  total,
  kinds,
  kindTitle = 'Type',
}: {
  value: ListFilter;
  onChange: (f: ListFilter) => void;
  shown: number;
  total: number;
  kinds?: Array<{ key: string; label: string }>;
  kindTitle?: string;
}) {
  const { colors: c } = useApp();
  const fmt = useFormat();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const n = activeFilterCount(value);
  const len = (m: number) => fmt.distance(m).replace(/\.0(?=\s)/, '');
  const lengths: Array<{ key: LengthBand; label: string }> = [
    { key: 'any', label: 'Any length' },
    { key: 'short', label: `Under ${len(5 * 1000)}` },
    { key: 'medium', label: `${len(5000)} to ${len(20_000)}` },
    { key: 'long', label: `${len(20_000)} to ${len(50_000)}` },
    { key: 'very-long', label: `Over ${len(50_000)}` },
  ];
  const set = (p: Partial<ListFilter>) => onChange({ ...value, ...p });

  const anim = useModalAnim(open);
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Chip label={n ? `Filter and sort (${n})` : 'Filter and sort'} icon="filter-list" selected={n > 0} onPress={() => setOpen(true)} />
        <T v="bodySm" tone="muted" numberOfLines={1} style={{ flex: 1, textAlign: 'right' }}>
          {`${shown === total ? total : `${shown} of ${total}`}${value.sort !== DEFAULT_FILTER.sort ? ` • ${SORT_LABEL[value.sort]}` : ''}`}
        </T>
      </View>
      <Modal visible={anim.mounted} transparent animationType="none" onRequestClose={() => setOpen(false)}>
        <Animated.View style={[{ flex: 1 }, anim.backdrop]}>
        <Pressable style={st.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Close filters" />
        </Animated.View>
        <Animated.View style={[st.sheet, anim.sheet, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant, paddingBottom: insets.bottom + spacing.md }]}>
          <ScrollView contentContainerStyle={{ gap: spacing.md }}>
            <T v="titleLg">Filter and sort</T>
            <Row title="Sort by">
              {SORTS.map((k) => (
                <Chip key={k} label={SORT_LABEL[k]} selected={value.sort === k} onPress={() => set({ sort: k })} />
              ))}
            </Row>
            <Row title="Sport">
              <Chip label="All" selected={value.sport === 'all'} onPress={() => set({ sport: 'all' })} />
              {RECORD_SPORTS.map((k) => (
                <Chip key={k} label={SPORT_INFO[k].label} icon={SPORT_INFO[k].icon} selected={value.sport === k} onPress={() => set({ sport: k })} />
              ))}
            </Row>
            {kinds?.length ? (
              <Row title={kindTitle}>
                <Chip label="All" selected={value.kind === 'all'} onPress={() => set({ kind: 'all' })} />
                {kinds.map((k) => (
                  <Chip key={k.key} label={k.label} selected={value.kind === k.key} onPress={() => set({ kind: k.key })} />
                ))}
              </Row>
            ) : null}
            <Row title="Length">
              {lengths.map((k) => (
                <Chip key={k.key} label={k.label} selected={value.length === k.key} onPress={() => set({ length: k.key })} />
              ))}
            </Row>
            <Row title="Date">
              {WHENS.map((k) => (
                <Chip key={k.key} label={k.label} selected={value.when === k.key} onPress={() => set({ when: k.key })} />
              ))}
            </Row>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Button label="Clear" kind="outline" style={{ flex: 1 }} onPress={() => onChange(DEFAULT_FILTER)} />
              <Button label={`Show ${shown}`} style={{ flex: 1 }} onPress={() => setOpen(false)} />
            </View>
          </ScrollView>
        </Animated.View>
      </Modal>
    </>
  );
}

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.xs }}>
      <T v="labelLg" tone="muted">
        {title}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>{children}</View>
    </View>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.25)' },
  sheet: { maxHeight: '80%', borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md },
});
