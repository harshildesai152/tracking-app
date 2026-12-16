import type { Sport } from '@tracking/core';
import { spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { Chip, Field, ListRow, T } from '../../components/ui';
import { SPORT_INFO, SPORT_ORDER } from '../../lib/sports';
import { useApp } from '../../state/app';

export default function ProfileInfoScreen() {
  const { settings, setSetting } = useApp();
  const [name, setName] = useState(settings.profileName);
  const favourites = settings.sports;
  const toggleFavourite = (s: Sport) => setSetting('sports', favourites.includes(s) ? favourites.filter((x) => x !== s) : [...favourites, s]);

  return (
    <Screen title="Profile information" subtitle="Only shown in the app on this phone">
      <Field label="Your name" value={name} onChangeText={setName} onBlur={() => setSetting('profileName', name.trim())} onSubmitEditing={() => setSetting('profileName', name.trim())} />
      <T v="titleMd">Main sport</T>
      <T v="bodySm" tone="muted">
        Used as the starting choice when you plan or record.
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {SPORT_ORDER.map((k) => (
          <Chip key={k} label={SPORT_INFO[k].label} icon={SPORT_INFO[k].icon} selected={settings.defaultSport === k} onPress={() => setSetting('defaultSport', k)} />
        ))}
      </View>
      <T v="titleMd">Favourite sports</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {SPORT_ORDER.map((k) => (
          <Chip key={k} label={SPORT_INFO[k].label} icon={SPORT_INFO[k].icon} selected={favourites.includes(k)} onPress={() => toggleFavourite(k)} />
        ))}
      </View>
      <SettingsGroup note="Your profile photo is changed by tapping it on the Profile tab.">
        <ListRow
          icon="directions-walk"
          title="Body, steps and calories"
          subtitle={settings.weightKg ? `${settings.units === 'imperial' ? `${Math.round(settings.weightKg / 0.45359237)} lb` : `${settings.weightKg} kg`} • steps ${settings.countSteps ? 'on' : 'off'}` : 'Add your weight for calories'}
          onPress={() => router.push('/settings/body')}
        />
        <ListRow icon="sos" title="Emergency contact" subtitle={settings.emergencyContactName || 'Not set'} onPress={() => router.push('/sos')} />
        <ListRow icon="local-fire-department" title="Fitness level" subtitle={`Level ${settings.fitnessLevel} of 5`} onPress={() => router.push('/settings/fitness')} />
      </SettingsGroup>
    </Screen>
  );
}
