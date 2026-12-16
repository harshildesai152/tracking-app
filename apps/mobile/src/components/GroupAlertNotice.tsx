import { spacing } from '@tracking/ui-tokens';
import { View } from 'react-native';
import { groupAlerts } from '../lib/groupWatch';
import { useGroupAlert } from '../state/useGroupAlert';
import { IconButton, Notice } from './ui';

/** The newest group ride alert, such as "Ravi has stopped", with a close button. Nothing when there is none. */
export function GroupAlertNotice() {
  const a = useGroupAlert();
  if (!a) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
      <View style={{ flex: 1 }}>
        <Notice tone="warning" icon="groups">
          {a.text}
        </Notice>
      </View>
      <IconButton icon="close" onPress={() => groupAlerts.dismiss()} label="Close alert" />
    </View>
  );
}
