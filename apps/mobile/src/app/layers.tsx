import { MAP_ATTRIBUTION } from '@tracking/providers';
import { router } from 'expo-router';
import { Screen } from '../components/Screen';
import { Button, ListRow, Notice, SectionTitle, T } from '../components/ui';
import { useApp } from '../state/app';

const STYLES = [
  { key: 'outdoor', title: 'Outdoor', body: 'Trails, terrain colours and points of interest' },
  { key: 'light', title: 'Light', body: 'Calm and clear, good for route lines' },
  { key: 'dark', title: 'Night', body: 'Dark map for riding or walking after sunset' },
] as const;

export default function LayersScreen() {
  const { settings, setSetting } = useApp();
  return (
    <Screen title="Map layers" footer={<Button label="Done" onPress={() => router.back()} />}>
      <SectionTitle>Base map</SectionTitle>
      {STYLES.map((s) => (
        <ListRow key={s.key} icon={settings.mapStyle === s.key ? 'radio-button-checked' : 'radio-button-unchecked'} title={s.title} subtitle={s.body} onPress={() => setSetting('mapStyle', s.key)} />
      ))}
      <T v="bodySm" tone="muted">In dark mode the Outdoor map switches to the Night map automatically.</T>
      <SectionTitle>Weather</SectionTitle>
      <ListRow icon="air" title="Wind and weather along a route" subtitle="Open a route and choose Wind and weather" />
      <Notice>Hillshading and satellite layers are not offered, because there is no free provider that allows them in an app like this.</Notice>
      <T v="labelSm" tone="muted">{MAP_ATTRIBUTION}</T>
    </Screen>
  );
}
