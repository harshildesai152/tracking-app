import { spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { InfoTip } from '../../components/InfoTip';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { Button, Field, ListRow, Notice, ToggleRow } from '../../components/ui';
import { ensureStepPermission, stepStatus, type StepStatus } from '../../lib/steps';
import { useApp } from '../../state/app';

const LB = 0.45359237;

export default function BodyScreen() {
  const { settings, setSetting } = useApp();
  const imperial = settings.units === 'imperial';
  const shown = (kg: number | null) => (kg == null ? '' : String(Math.round(imperial ? kg / LB : kg)));
  const [weight, setWeight] = useState(shown(settings.weightKg));
  const [status, setStatus] = useState<StepStatus>(stepStatus());
  useEffect(() => {
    // Picks up a permission turned on in Android settings while away from the app.
    const sub = AppState.addEventListener('change', (st) => st === 'active' && setStatus(stepStatus()));
    return () => sub.remove();
  }, []);

  const saveWeight = () => {
    const n = Number.parseFloat(weight.replace(',', '.'));
    if (!weight.trim()) {
      void setSetting('weightKg', null);
      return;
    }
    if (!Number.isFinite(n)) return;
    const kg = imperial ? n * LB : n;
    if (kg < 20 || kg > 300) return;
    void setSetting('weightKg', Math.round(kg * 10) / 10);
    setWeight(shown(kg));
  };

  const stepNote =
    status === 'ok'
      ? "Your phone's step sensor is ready."
      : status === 'denied'
        ? 'Steps need the physical activity permission. You are asked when you start a walk, hike or run.'
        : status === 'missing'
          ? 'This phone has no step sensor, so steps cannot be counted.'
          : 'Steps are counted on Android phones.';

  return (
    <Screen
      title="Body, steps and calories"
      subtitle="Stays on this phone"
      right={
        <InfoTip title="How calories are worked out">
          Calories on foot use the ACSM walking and running equations with your speed and climbing; on a bike they use standard riding values for your speed plus the work of climbing.
        </InfoTip>
      }
    >
      <SettingsGroup title="Weight" note="Used only to work out calories. Leave it empty to use an average weight.">
        <View style={{ padding: spacing.md }}>
          <Field
            label={imperial ? 'Your weight in pounds' : 'Your weight in kilograms'}
            value={weight}
            onChangeText={setWeight}
            onBlur={saveWeight}
            onSubmitEditing={saveWeight}
            keyboardType="decimal-pad"
            placeholder={imperial ? 'For example 160' : 'For example 70'}
          />
        </View>
      </SettingsGroup>

      <SettingsGroup title="Steps" note={stepNote}>
        <ToggleRow icon="directions-walk" title="Count steps" subtitle="On walks, hikes, treks and runs" value={settings.countSteps} onChange={(v) => setSetting('countSteps', v)} />
      </SettingsGroup>
      {settings.countSteps && status === 'denied' ? (
        <View style={{ gap: spacing.sm }}>
          <Notice icon="directions-walk">Allow physical activity access now, so steps count from your next recording.</Notice>
          <Button label="Allow step counting" icon="check" kind="tonal" onPress={async () => setStatus(await ensureStepPermission())} />
        </View>
      ) : null}

      <SettingsGroup title="Fitness">
        <ListRow icon="local-fire-department" title="Fitness level" subtitle={`Level ${settings.fitnessLevel} of 5, makes time estimates fit your pace`} onPress={() => router.push('/settings/fitness')} />
      </SettingsGroup>
    </Screen>
  );
}
