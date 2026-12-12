import { radii, spacing } from '@tracking/ui-tokens';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Alert, Linking, Share, View } from 'react-native';
import { Screen } from '../components/Screen';
import { Button, Card, Field, Notice, SectionTitle, T } from '../components/ui';
import { osmLink, useHere } from '../lib/useHere';
import { useApp } from '../state/app';

export default function SosScreen() {
  const { settings, setSetting, colors: c } = useApp();
  const { here, error, loading, refresh } = useHere();
  const [contactName, setContactName] = useState(settings.emergencyContactName);
  const [contactPhone, setContactPhone] = useState(settings.emergencyContactPhone);
  const [number, setNumber] = useState(settings.emergencyNumber);
  const [notes, setNotes] = useState(settings.medicalNotes);

  const coords = here ? `${here.lat.toFixed(5)}, ${here.lon.toFixed(5)}` : null;
  const message = here
    ? `I need help. My position is ${coords}${here.accuracy ? ` (accurate to about ${Math.round(here.accuracy)} m)` : ''}${here.ele != null ? `, altitude ${Math.round(here.ele)} m` : ''}. Map: ${osmLink(here)}${notes.trim() ? `\nMedical: ${notes.trim()}` : ''}`
    : '';

  const call = (n: string) => Linking.openURL(`tel:${n.replace(/[^\d+]/g, '')}`).catch(() => Alert.alert('Could not open the phone app'));
  const sms = (n: string) => Linking.openURL(`sms:${n.replace(/[^\d+]/g, '')}?body=${encodeURIComponent(message)}`).catch(() => Alert.alert('Could not open messages'));
  const save = () =>
    Promise.all([
      setSetting('emergencyContactName', contactName.trim()),
      setSetting('emergencyContactPhone', contactPhone.trim()),
      setSetting('emergencyNumber', number.trim() || '112'),
      setSetting('medicalNotes', notes.trim()),
    ]);

  return (
    <Screen title="SOS" subtitle="Your position and emergency numbers">
      <Card style={{ gap: spacing.sm, borderColor: c.error, borderWidth: 2 }}>
        <T v="labelMd" tone="muted">
          Your position
        </T>
        {coords ? <T v="headlineMd" selectable>{coords}</T> : <T tone="muted">{loading ? 'Finding your position…' : (error ?? '')}</T>}
        {here?.accuracy ? <T tone="muted">{`Accurate to about ${Math.round(here.accuracy)} m${here.ele != null ? ` • altitude ${Math.round(here.ele)} m` : ''}`}</T> : null}
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button label="Refresh" icon="my-location" kind="outline" compact style={{ flex: 1 }} onPress={refresh} loading={loading} />
          <Button label="Copy" icon="content-copy" kind="outline" compact style={{ flex: 1 }} disabled={!coords} onPress={() => coords && Clipboard.setStringAsync(coords).then(() => Alert.alert('Copied', coords))} />
          <Button label="Share" icon="share" kind="outline" compact style={{ flex: 1 }} disabled={!here} onPress={() => Share.share({ message })} />
        </View>
      </Card>

      <Button label={`Call ${settings.emergencyNumber}`} icon="phone" kind="danger" onPress={() => call(settings.emergencyNumber)} style={{ borderRadius: radii.lg }} />
      {settings.emergencyContactPhone ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button label={`Call ${settings.emergencyContactName || 'contact'}`} icon="phone" kind="tonal" style={{ flex: 1 }} onPress={() => call(settings.emergencyContactPhone)} />
          <Button label="Text my position" icon="sms" kind="tonal" style={{ flex: 1 }} disabled={!here} onPress={() => sms(settings.emergencyContactPhone)} />
        </View>
      ) : null}
      <Notice>The app does not contact anyone by itself. Calls and texts open your phone app so you can check them first. Without signal, read your position to rescuers when you reach one.</Notice>

      <SectionTitle>Emergency card</SectionTitle>
      <Field label="Emergency number" value={number} onChangeText={setNumber} keyboardType="phone-pad" />
      <Field label="Contact name" value={contactName} onChangeText={setContactName} />
      <Field label="Contact phone" value={contactPhone} onChangeText={setContactPhone} keyboardType="phone-pad" />
      <Field label="Medical notes (allergies, conditions)" value={notes} onChangeText={setNotes} multiline />
      <Button label="Save emergency card" onPress={() => save().then(() => Alert.alert('Saved', 'Kept on this phone only.'))} />
    </Screen>
  );
}
