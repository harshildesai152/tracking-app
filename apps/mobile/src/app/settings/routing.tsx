import { spacing } from '@tracking/ui-tokens';
import { useEffect, useState } from 'react';
import { Alert, Linking } from 'react-native';
import { Screen } from '../../components/Screen';
import { Button, Card, Field, Notice, T } from '../../components/ui';
import { getOrsKey, setOrsKey } from '../../lib/providers';
import { usePlanner } from '../../state/planner';

export default function RoutingKeyScreen() {
  const planner = usePlanner();
  const [key, setKey] = useState('');
  const [savedKey, setSavedKey] = useState(false);

  useEffect(() => {
    getOrsKey().then((k) => setSavedKey(!!k));
  }, []);

  const saveKey = async () => {
    await setOrsKey(key.trim());
    setSavedKey(!!key.trim());
    setKey('');
    planner.replan();
    Alert.alert(key.trim() ? 'Key saved' : 'Key removed', key.trim() ? 'It is stored in your phone’s secure storage and only sent to openrouteservice.' : 'Route planning is off until you add a key.');
  };

  return (
    <Screen title="Route planning key">
      <Card style={{ gap: spacing.sm }}>
        <T v="titleMd">openrouteservice key</T>
        <T tone="muted">Planning routes on trails and roads uses openrouteservice. Create a free key with your own account, then paste it here.</T>
        {savedKey ? <Notice icon="key">A key is saved on this phone.</Notice> : <Notice tone="warning">No key yet, so the planner cannot draw routes.</Notice>}
        <Field label={savedKey ? 'Replace key' : 'Paste key'} value={key} onChangeText={setKey} autoCapitalize="none" autoCorrect={false} secureTextEntry />
        <Button label={key.trim() ? 'Save key' : savedKey ? 'Remove key' : 'Save key'} kind="tonal" onPress={saveKey} disabled={!key.trim() && !savedKey} />
        <Button label="Get a free key" kind="ghost" icon="open-in-new" onPress={() => Linking.openURL('https://openrouteservice.org/dev/#/signup')} />
      </Card>
    </Screen>
  );
}
