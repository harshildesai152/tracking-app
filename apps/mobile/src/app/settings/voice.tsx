import { spacing } from '@tracking/ui-tokens';
import * as Speech from 'expo-speech';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { Sheet } from '../../components/Sheet';
import { Button, Chip, ListRow, Notice, T, ToggleRow } from '../../components/ui';
import { session } from '../../lib/session';
import { useApp } from '../../state/app';

const TIMING = [
  { value: 0.7, label: 'Later', note: 'Suits walking' },
  { value: 1, label: 'Normal', note: 'Suits most trips' },
  { value: 1.5, label: 'Earlier', note: 'Suits fast cycling' },
] as const;

const VOLUME = [
  { value: 0.5, label: 'Quiet' },
  { value: 0.75, label: 'Medium' },
  { value: 1, label: 'Loud' },
] as const;

type Open = 'timing' | 'volume' | 'language' | 'voice' | null;

const radio = (on: boolean) => (on ? 'radio-button-checked' : 'radio-button-unchecked');

export default function VoiceSettings() {
  const { settings, setSetting } = useApp();
  const [voices, setVoices] = useState<Speech.Voice[]>([]);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<Open>(null);

  useEffect(() => {
    Speech.getAvailableVoicesAsync().then((v) =>
      setVoices(
        v.sort((a, b) => a.language.localeCompare(b.language) || a.name.localeCompare(b.name)),
      ),
    );
  }, []);

  const languages = [...new Set(voices.map((v) => v.language))];
  const lang = settings.voiceLanguage;
  const shown = all ? voices : voices.filter((v) => v.language === lang);
  const chosenVoice = settings.voiceId
    ? voices.find((v) => v.identifier === settings.voiceId)
    : undefined;

  const timing = TIMING.find((t) => t.value === settings.announcementScale);
  const volume = VOLUME.find((v) => v.value === settings.voiceVolume);
  // Voice, volume and language are used by split announcements too, so they stay while either is on.
  const speaks = settings.voiceEnabled || settings.announceSplits;

  const test = () => {
    Speech.stop();
    Speech.speak('In 200 metres, turn left onto the ridge trail.', {
      language: settings.voiceLanguage,
      ...(settings.voiceId ? { voice: settings.voiceId } : {}),
      volume: settings.voiceVolume,
    });
  };

  const close = () => setOpen(null);

  return (
    <Screen title="Voice navigation">
      <SettingsGroup>
        <ToggleRow
          icon="record-voice-over"
          title="Spoken directions"
          subtitle="Turns and warnings read out loud"
          value={settings.voiceEnabled}
          onChange={(v) => {
            setSetting('voiceEnabled', v);
            session.setVoice(v);
          }}
        />
        <ToggleRow
          icon="timer"
          title="Speak each split"
          subtitle={
            settings.units === 'imperial'
              ? 'Time and pace at every mile while recording'
              : 'Time and pace at every kilometre while recording'
          }
          value={settings.announceSplits}
          onChange={(v) => setSetting('announceSplits', v)}
        />
      </SettingsGroup>

      {speaks ? (
        <SettingsGroup title="How it sounds">
          {settings.voiceEnabled ? (
            <ListRow
              icon="schedule"
              title="How early it speaks"
              subtitle={timing?.label ?? 'Custom'}
              onPress={() => setOpen('timing')}
            />
          ) : null}
          <ListRow
            icon="volume-up"
            title="Volume"
            subtitle={volume?.label ?? 'Custom'}
            onPress={() => setOpen('volume')}
          />
          <ListRow
            icon="language"
            title="Language"
            subtitle={lang}
            onPress={() => setOpen('language')}
          />
          <ListRow
            icon="graphic-eq"
            title="Voice"
            subtitle={chosenVoice?.name ?? 'Phone default'}
            onPress={() => setOpen('voice')}
          />
          <ListRow
            icon="play-circle-outline"
            title="Play a sample"
            subtitle="Hear how it will sound"
            onPress={test}
            right={<View />}
          />
        </SettingsGroup>
      ) : (
        <T v="bodySm" tone="muted">
          Turn on spoken directions or splits to choose the voice, volume and language.
        </T>
      )}

      <Sheet open={open === 'timing'} onClose={close} title="How early it speaks">
        <View>
          {TIMING.map((t) => (
            <ListRow
              key={t.label}
              icon={radio(t.value === settings.announcementScale)}
              title={t.label}
              subtitle={t.note}
              right={<View />}
              onPress={() => {
                setSetting('announcementScale', t.value);
                close();
              }}
            />
          ))}
        </View>
      </Sheet>

      <Sheet open={open === 'volume'} onClose={close} title="Volume">
        <View>
          {VOLUME.map((v) => (
            <ListRow
              key={v.label}
              icon={radio(v.value === settings.voiceVolume)}
              title={v.label}
              right={<View />}
              onPress={() => setSetting('voiceVolume', v.value)}
            />
          ))}
        </View>
        <Button label="Play a sample" icon="volume-up" kind="outline" onPress={test} />
      </Sheet>

      <Sheet open={open === 'language'} onClose={close} title="Language">
        {voices.length === 0 ? (
          <Notice>
            No voices were found. Install a text-to-speech voice in your phone settings.
          </Notice>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {(all ? languages : languages.filter((l) => l.startsWith('en') || l === lang)).map(
            (l) => (
              <Chip
                key={l}
                label={l}
                selected={l === lang}
                onPress={() => {
                  setSetting('voiceLanguage', l);
                  setSetting('voiceId', null);
                }}
              />
            ),
          )}
          <Chip label={all ? 'Fewer' : 'All languages'} onPress={() => setAll((a) => !a)} />
        </View>
        <T v="bodySm" tone="muted">
          Directions are written in English; other languages read them with that accent.
        </T>
      </Sheet>

      <Sheet open={open === 'voice'} onClose={close} title="Voice">
        <View>
          <ListRow
            icon={radio(!settings.voiceId)}
            title="Phone default"
            right={<View />}
            onPress={() => setSetting('voiceId', null)}
          />
          {shown.map((v) => (
            <ListRow
              key={v.identifier}
              icon={radio(settings.voiceId === v.identifier)}
              title={v.name}
              subtitle={`${v.language}${v.quality === Speech.VoiceQuality.Enhanced ? ' • enhanced' : ''}`}
              right={<View />}
              onPress={() => setSetting('voiceId', v.identifier)}
            />
          ))}
        </View>
        {all ? null : (
          <T v="bodySm" tone="muted">
            {`Voices for ${lang}. Change the language to see others.`}
          </T>
        )}
        <Button label="Play a sample" icon="volume-up" kind="outline" onPress={test} />
      </Sheet>
    </Screen>
  );
}
