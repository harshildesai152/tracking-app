import { spacing } from '@tracking/ui-tokens';
import { View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Card, T } from '../../components/ui';
import CHANGES_JSON from '../../whats-new.json';

/** The list lives in whats-new.json, so each build's update prompt can show the newest entry too. */
const CHANGES: Array<{ title: string; items: string[] }> = CHANGES_JSON;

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
