import type { Sport } from '@tracking/core';
import { radii, spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Screen } from '../components/Screen';
import { Button, Icon, Pill, T } from '../components/ui';
import { SPORT_INFO } from '../lib/sports';
import { useApp } from '../state/app';

const CHOICES: Sport[] = ['hiking', 'gravel-cycling', 'mountain-biking', 'road-cycling', 'running', 'walking'];

export default function Onboarding() {
  const { colors: c, setSetting, settings } = useApp();
  const [picked, setPicked] = useState<Sport[]>(settings.sports.length ? settings.sports : ['hiking']);
  const toggle = (s: Sport) => setPicked((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]));

  const finish = async () => {
    const sports = picked.length ? picked : (['hiking'] as Sport[]);
    await setSetting('sports', sports);
    await setSetting('defaultSport', sports[0] ?? 'hiking');
    await setSetting('onboarded', true);
    router.replace('/plan');
  };

  return (
    <Screen
      footer={
        <>
          <Button label={picked.length ? 'Start exploring' : 'Pick at least one sport'} onPress={finish} disabled={!picked.length} />
          <T v="bodySm" tone="muted" style={{ textAlign: 'center' }}>
            No account needed. Everything stays on this phone.
          </T>
        </>
      }
    >
      <View style={s.brand}>
        <View style={[s.logo, { backgroundColor: c.primary }]}>
          <Icon name="explore" size={18} color={c.onPrimary} />
        </View>
        <T v="headlineSm">Tracking App</T>
      </View>
      <Pill icon="wifi-off" label="Works offline once maps are saved" tone="primary" />
      <T v="displayLg">Choose your outdoor sports</T>
      <T v="bodyLg" tone="muted">
        Your first pick becomes the default for planning. Route surfaces, climbing estimates and voice cues follow the sport you choose.
      </T>
      <View style={s.grid}>
        {CHOICES.map((sport) => {
          const info = SPORT_INFO[sport];
          const on = picked.includes(sport);
          return (
            <Pressable
              key={sport}
              onPress={() => toggle(sport)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={[s.tile, { backgroundColor: on ? c.primary : c.surfaceContainerLowest, borderColor: on ? c.primary : c.outlineVariant }]}
            >
              <Icon name={info.icon} size={28} color={on ? c.onPrimary : c.primary} />
              <T v="titleMd" tone={on ? 'onPrimary' : 'default'}>
                {info.label}
              </T>
              {on ? <Icon name="check-circle" size={18} color={c.onPrimary} style={s.check} /> : null}
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  logo: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  tile: { width: '47%', flexGrow: 1, height: 112, borderRadius: radii.lg, borderWidth: 1, padding: spacing.lg, justifyContent: 'space-between' },
  check: { position: 'absolute', top: spacing.md, right: spacing.md },
});
