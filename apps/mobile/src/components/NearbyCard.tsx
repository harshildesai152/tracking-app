import { spacing } from '@tracking/ui-tokens';
import { Alert } from 'react-native';
import { hasNearbyPermissions, nearbySupported, requestNearbyPermissions } from '../lib/groupNearby';
import { restartNearby } from '../lib/groupShare';
import { useApp } from '../state/app';
import { useNearby } from '../state/useNearby';
import { Button, Card, ToggleRow } from './ui';

/** The group page switch for passing positions to phones close by, without internet. */
export function NearbyCard() {
  const { settings, setSetting } = useApp();
  const n = useNearby();
  if (!nearbySupported()) return null;
  const on = settings.groupNearby !== 'off';

  const allow = async () => {
    const ok = (await hasNearbyPermissions()) || (await requestNearbyPermissions());
    if (!ok) {
      Alert.alert('Not allowed', 'Phones close by need the "Nearby devices" permission. You can allow it in Android settings for this app.');
      return false;
    }
    restartNearby();
    return true;
  };

  const toggle = async (v: boolean) => {
    if (!v) {
      await setSetting('groupNearby', 'off');
      return;
    }
    if (await allow()) await setSetting('groupNearby', 'auto');
  };

  const subtitle = !on
    ? 'Off'
    : n.error === 'permission'
      ? 'Needs the Nearby devices permission'
      : n.error === 'failed'
        ? 'Could not start. Check that Bluetooth is on'
        : n.running
          ? n.peers > 0
            ? `${n.peers} ${n.peers === 1 ? 'phone' : 'phones'} connected`
            : 'Looking for phones in your group'
          : 'Starting';

  return (
    <Card style={{ paddingVertical: 0 }}>
      <ToggleRow icon="bluetooth" title="Phones close by" subtitle={subtitle} value={on} onChange={(v) => void toggle(v)} />
      {on && (n.error === 'permission' || n.error === 'failed') ? (
        <Button label={n.error === 'permission' ? 'Allow' : 'Try again'} icon={n.error === 'permission' ? 'check' : 'refresh'} kind="tonal" style={{ marginBottom: spacing.md }} onPress={() => void allow()} />
      ) : null}
    </Card>
  );
}
