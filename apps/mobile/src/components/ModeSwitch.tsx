import { radii, spacing } from '@tracking/ui-tokens';
import { Pressable, StyleSheet, View } from 'react-native';
import { MODE_INFO, type TrackMode } from '../lib/sports';
import { useApp } from '../state/app';
import { Icon, T } from './ui';

const ORDER: TrackMode[] = ['fitness', 'travel', 'all'];

/**
 * The one Fitness or Travel switch. It is a single setting, so changing it on any page changes
 * what every list, chart and history in the app shows.
 */
export function ModeSwitch() {
  const { colors: c, settings, setSetting } = useApp();
  const mode = settings.trackMode;
  const fill = (m: TrackMode) => (m === 'fitness' ? c.primary : m === 'travel' ? c.tertiary : c.onSurfaceVariant);
  const ink = (m: TrackMode) => (m === 'fitness' ? c.onPrimary : m === 'travel' ? c.onTertiary : c.surface);
  return (
    <View style={[st.wrap, { backgroundColor: c.surfaceContainer, borderColor: c.outlineVariant }]} accessibilityRole="tablist">
      {ORDER.map((m) => {
        const on = m === mode;
        return (
          <Pressable
            key={m}
            onPress={() => void setSetting('trackMode', m)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={m === 'all' ? 'Show fitness and travel together' : `Show only ${MODE_INFO[m].label.toLowerCase()}`}
            style={[st.part, m === 'all' && { flex: 0.8 }, on && { backgroundColor: fill(m) }]}
          >
            <Icon name={MODE_INFO[m].icon} size={17} color={on ? ink(m) : c.onSurfaceVariant} />
            <T v="labelLg" style={{ color: on ? ink(m) : c.onSurfaceVariant }} numberOfLines={1}>
              {MODE_INFO[m].label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  card: { gap: spacing.sm, padding: spacing.md, borderRadius: radii.lg, borderWidth: 1 },
  wrap: { flexDirection: 'row', padding: 4, gap: 4, borderRadius: radii.xl, borderWidth: StyleSheet.hairlineWidth },
  part: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 9, borderRadius: radii.lg },
});

const CAPTION: Record<TrackMode, string> = {
  fitness: 'The whole app shows only walks, runs, hikes and rides, and recording offers only those types.',
  travel: 'The whole app shows only car, two-wheeler, train and bus trips, and recording offers only those types.',
  all: 'The whole app shows fitness and travel together, and recording offers every type.',
};

/** The one place to set the app mode, on the Settings page. */
export function AppModeCard() {
  const { colors: c, settings } = useApp();
  return (
    <View style={[st.card, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }]}>
      <T v="titleMd">App mode</T>
      <ModeSwitch />
      <T v="bodySm" tone="muted">
        {CAPTION[settings.trackMode]}
      </T>
    </View>
  );
}
