import { spacing } from '@tracking/ui-tokens';
import * as Speech from 'expo-speech';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Screen } from '../../components/Screen';
import { Button, Chip, ListRow, Notice, SectionTitle, Segmented, T, ToggleRow } from '../../components/ui';
import { session } from '../../lib/session';
import { useApp } from '../../state/app';

export default function VoiceSettings() {
  const { settings, setSetting } = useApp();
  const [voices, setVoices] = useState<Speech.Voice[]>([]);
  const [all, setAll] = useState(false);

  useEffect(() => {
    Speech.getAvailableVoicesAsync().then((v) => setVoices(v.sort((a, b) => a.language.localeCompare(b.language) || a.name.localeCompare(b.name))));
  }, []);

  const languages = [...new Set(voices.map((v) => v.language))];
  const lang = settings.voiceLanguage;
  const shown = all ? voices : voices.filter((v) => v.language === lang);

  const test = () => {
    Speech.stop();
    Speech.speak('In 200 metres, turn left onto the ridge trail.', {
      language: settings.voiceLanguage,
      ...(settings.voiceId ? { voice: settings.voiceId } : {}),
      volume: settings.voiceVolume,
    });
  };

  return (
    <Screen title="Voice navigation" footer={<Button label="Play a sample" icon="volume-up" onPress={test} />}>
      <ToggleRow
        icon="record-voice-over"
        title="Spoken directions"
        value={settings.voiceEnabled}
        onChange={(v) => {
          setSetting('voiceEnabled', v);
          session.setVoice(v);
        }}
      />
      <ToggleRow
        icon="timer"
        title="Speak each split"
        subtitle={settings.units === 'imperial' ? 'Time and pace at every mile while recording' : 'Time and pace at every kilometre while recording'}
        value={settings.announceSplits}
        onChange={(v) => setSetting('announceSplits', v)}
      />
      <SectionTitle>How early it speaks</SectionTitle>
      <Segmented
        options={[
          { key: '0.7', label: 'Later' },
          { key: '1', label: 'Normal' },
          { key: '1.5', label: 'Earlier' },
        ]}
        value={String(settings.announcementScale) as '0.7' | '1' | '1.5'}
        onChange={(k) => setSetting('announcementScale', Number(k))}
      />
      <T v="bodySm" tone="muted">Earlier suits fast cycling; later suits walking.</T>
      <SectionTitle>Volume</SectionTitle>
      <Segmented
        options={[
          { key: '0.5', label: 'Quiet' },
          { key: '0.75', label: 'Medium' },
          { key: '1', label: 'Loud' },
        ]}
        value={String(settings.voiceVolume) as '0.5' | '0.75' | '1'}
        onChange={(k) => setSetting('voiceVolume', Number(k))}
      />
      <SectionTitle>Language</SectionTitle>
      {voices.length === 0 ? <Notice>No voices were found. Install a text-to-speech voice in your phone settings.</Notice> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {(all ? languages : languages.filter((l) => l.startsWith('en') || l === lang)).map((l) => (
          <Chip
            key={l}
            label={l}
            selected={l === lang}
            onPress={() => {
              setSetting('voiceLanguage', l);
              setSetting('voiceId', null);
            }}
          />
        ))}
        <Chip label={all ? 'Fewer' : 'All languages'} onPress={() => setAll((a) => !a)} />
      </View>
      <T v="bodySm" tone="muted">Directions are written in English; other languages read them with that accent.</T>
      <SectionTitle>Voice</SectionTitle>
      <ListRow icon={settings.voiceId ? 'radio-button-unchecked' : 'radio-button-checked'} title="Phone default" onPress={() => setSetting('voiceId', null)} />
      {shown.map((v) => (
        <ListRow
          key={v.identifier}
          icon={settings.voiceId === v.identifier ? 'radio-button-checked' : 'radio-button-unchecked'}
          title={v.name}
          subtitle={`${v.language}${v.quality === Speech.VoiceQuality.Enhanced ? ' • enhanced' : ''}`}
          onPress={() => setSetting('voiceId', v.identifier)}
        />
      ))}
    </Screen>
  );
}
