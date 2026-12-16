import { spacing } from '@tracking/ui-tokens';
import { useEffect, useState } from 'react';
import { Alert, Linking } from 'react-native';
import { InfoTip } from '../../components/InfoTip';
import { Screen } from '../../components/Screen';
import { VALHALLA_DEFAULT_SERVER } from '@tracking/providers';
import { Button, Card, Field, Notice, T } from '../../components/ui';
import { useApp } from '../../state/app';
import { getOrsKey, setOrsKey } from '../../lib/providers';
import { usePlanner } from '../../state/planner';

export default function RoutingKeyScreen() {
  const planner = usePlanner();
  const { settings, setSetting } = useApp();
  const [server, setServer] = useState(settings.routingServer);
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
    Alert.alert(key.trim() ? 'Key saved' : 'Key removed', key.trim() ? 'It is stored in your phone’s secure storage and only sent to openrouteservice.' : 'Routes are planned with the free route server again.');
  };

  return (
    <Screen
      title="Route planning"
      right={
        <InfoTip title="How routes are planned">
          Routes are planned with Valhalla on the free server run by FOSSGIS, with OpenStreetMap data. No key or account is needed. It is shared by many people, so it allows one request a second and can be slow or down at times. With your own free openrouteservice key, routes come from openrouteservice instead, with surface and way type details and better loops.
        </InfoTip>
      }
    >
      <Card style={{ gap: spacing.sm }}>
        <T v="titleMd">Route server</T>
        <T tone="muted">Free server with OpenStreetMap data. No key needed.</T>
        <Field label="Server address" value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <Button
          label="Save server"
          kind="tonal"
          disabled={server.trim() === settings.routingServer}
          onPress={() => {
            const v = server.trim() || VALHALLA_DEFAULT_SERVER;
            if (!/^https:\/\//.test(v)) return Alert.alert('Use an https address', 'The server address has to start with https://');
            setSetting('routingServer', v);
            setServer(v);
            planner.replan();
          }}
        />
        {settings.routingServer !== VALHALLA_DEFAULT_SERVER ? (
          <Button
            label="Use the free FOSSGIS server"
            kind="ghost"
            onPress={() => {
              setSetting('routingServer', VALHALLA_DEFAULT_SERVER);
              setServer(VALHALLA_DEFAULT_SERVER);
              planner.replan();
            }}
          />
        ) : null}
      </Card>
      <Card style={{ gap: spacing.sm }}>
        <T v="titleMd">Your own openrouteservice key (optional)</T>
        {savedKey ? <Notice icon="key">A key is saved on this phone and is used for routes.</Notice> : <Notice>No key saved. Routes use the free route server above.</Notice>}
        <Field label={savedKey ? 'Replace key' : 'Paste key'} value={key} onChangeText={setKey} autoCapitalize="none" autoCorrect={false} secureTextEntry />
        <Button label={key.trim() ? 'Save key' : savedKey ? 'Remove key' : 'Save key'} kind="tonal" onPress={saveKey} disabled={!key.trim() && !savedKey} />
        <Button label="Get a free key" kind="ghost" icon="open-in-new" onPress={() => Linking.openURL('https://openrouteservice.org/dev/#/signup')} />
      </Card>
    </Screen>
  );
}
