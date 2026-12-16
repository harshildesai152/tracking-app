import { MAP_KEY_INFO, type MapKeyId } from '@tracking/providers';
import { spacing } from '@tracking/ui-tokens';
import { useState } from 'react';
import { Alert } from 'react-native';
import { InfoTip } from '../../components/InfoTip';
import { Screen } from '../../components/Screen';
import { Button, Card, Field, Notice, T } from '../../components/ui';
import { setMapKey, useMapKeys } from '../../lib/mapKeys';

function KeyCard({ id, saved }: { id: MapKeyId; saved: boolean }) {
  const info = MAP_KEY_INFO[id];
  const [value, setValue] = useState('');
  const save = async () => {
    await setMapKey(id, value);
    setValue('');
    Alert.alert(value.trim() ? 'Key saved' : 'Key removed', value.trim() ? `${info.usedFor} is ready to use.` : `${info.usedFor} is turned off until you add a key again.`);
  };
  return (
    <Card style={{ gap: spacing.sm }}>
      <T v="titleMd">{info.label}</T>
      <T tone="muted">{`For: ${info.usedFor}. ${info.getIt}`}</T>
      {saved ? <Notice icon="key">A key is saved on this phone.</Notice> : null}
      <Field label={saved ? 'Replace key' : 'Paste key'} value={value} onChangeText={setValue} autoCapitalize="none" autoCorrect={false} secureTextEntry />
      <Button label={value.trim() ? 'Save key' : 'Remove key'} kind="tonal" onPress={save} disabled={!value.trim() && !saved} />
    </Card>
  );
}

export default function MapKeysScreen() {
  const keys = useMapKeys();
  return (
    <Screen
      title="Map keys"
      subtitle="Optional, for extra map types"
      right={
        <InfoTip title="About map keys">
          These maps are free, but their providers ask each user to make their own key. Keys stay in this phone's secure storage and are only sent to the provider they belong to. They are not part of backups.
        </InfoTip>
      }
    >
      {(Object.keys(MAP_KEY_INFO) as MapKeyId[]).map((id) => (
        <KeyCard key={id} id={id} saved={!!keys?.[id]} />
      ))}
    </Screen>
  );
}
