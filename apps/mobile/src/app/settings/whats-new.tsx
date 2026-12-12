import { spacing } from '@tracking/ui-tokens';
import { View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Card, T } from '../../components/ui';

const CHANGES: Array<{ title: string; items: string[] }> = [
  { title: 'Settings in one place', items: ['Tools and settings grouped in Settings', 'Home address, temperature unit, used storage, offline map preferences, troubleshooting'] },
  { title: 'History, timeline and vehicles', items: ['Car and two-wheeler tracking', 'Route history with switches, colours and joining routes', 'Timeline with times and places', 'New app logo'] },
  { title: 'Map layers and profile', items: ['National topo maps, satellite with your own key, sport routes, heatmap, wildfires', 'New profile with timeline and photos'] },
  { title: 'Fixes', items: ['Zooms to you when recording starts', 'Light theme', 'Heading arrow follows the phone', 'Less GPS drift while standing still'] },
];

export default function WhatsNewScreen() {
  return (
    <Screen title="What's new">
      {CHANGES.map((c) => (
        <Card key={c.title} style={{ gap: spacing.xs }}>
          <T v="titleMd">{c.title}</T>
          {c.items.map((i) => (
            <View key={i} style={{ flexDirection: 'row', gap: spacing.sm }}>
              <T tone="muted">•</T>
              <T tone="muted" style={{ flex: 1 }}>
                {i}
              </T>
            </View>
          ))}
        </Card>
      ))}
    </Screen>
  );
}
