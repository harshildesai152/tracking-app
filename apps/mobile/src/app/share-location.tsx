import { radii, spacing } from '@tracking/ui-tokens';
import { useEffect, useRef } from 'react';
import { Share, View } from 'react-native';
import { Screen } from '../components/Screen';
import { TrailMap, type TrailMapHandle } from '../components/TrailMap';
import { Button, Notice, T } from '../components/ui';
import { osmLink, useHere } from '../lib/useHere';
import { useApp } from '../state/app';

export default function ShareLocation() {
  const { colors: c } = useApp();
  const { here, error, loading, refresh } = useHere();
  const map = useRef<TrailMapHandle>(null);
  useEffect(() => {
    if (here) map.current?.centerOn(here, 15);
  }, [here]);
  return (
    <Screen title="Share my location" footer={<Button label="Share position" icon="share" disabled={!here} onPress={() => here && Share.share({ message: `I'm here: ${here.lat.toFixed(5)}, ${here.lon.toFixed(5)} ${osmLink(here)}` })} />}>
      <View style={{ height: 300, borderRadius: radii.lg, overflow: 'hidden' }}>
        <TrailMap ref={map} pins={here ? [{ id: 'me', at: here, color: c.secondary, size: 16 }] : []} />
      </View>
      {error ? <Notice tone="warning">{error}</Notice> : null}
      <T tone="muted">{here ? `${here.lat.toFixed(5)}, ${here.lon.toFixed(5)}` : loading ? 'Finding your position…' : ''}</T>
      <Button label="Refresh position" icon="my-location" kind="outline" onPress={refresh} loading={loading} />
      <View style={{ gap: spacing.xs }}>
        <Notice>This sends your position once, through the app you choose. Live tracking would need a server, so the app does not offer it.</Notice>
      </View>
    </Screen>
  );
}
