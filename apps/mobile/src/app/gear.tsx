import { distanceToService, type Gear, type GearKind } from '@tracking/db';
import { spacing } from '@tracking/ui-tokens';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { ActionMenu } from '../components/ActionMenu';
import { Screen } from '../components/Screen';
import { Button, Card, Chip, Empty, Field, IconButton, Pill, StatRow, T, ToggleRow, type IconName } from '../components/ui';
import { useFormat } from '../lib/format';
import { useApp } from '../state/app';

const KINDS: Array<{ kind: GearKind; label: string; icon: IconName }> = [
  { kind: 'bike', label: 'Bike', icon: 'directions-bike' },
  { kind: 'e-bike', label: 'E-bike', icon: 'electric-bike' },
  { kind: 'shoes', label: 'Shoes', icon: 'directions-run' },
  { kind: 'boots', label: 'Boots', icon: 'hiking' },
  { kind: 'other', label: 'Other', icon: 'backpack' },
];

export default function GearScreen() {
  const { repos, settings, dataVersion, dataChanged } = useApp();
  const f = useFormat();
  const km = settings.units === 'imperial' ? 1609.344 : 1000;
  const unit = settings.units === 'imperial' ? 'mi' : 'km';
  const [items, setItems] = useState<Gear[]>([]);
  const [showRetired, setShowRetired] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<GearKind>('bike');
  const [start, setStart] = useState('');
  const [service, setService] = useState('');

  useEffect(() => {
    repos.gear.list(showRetired).then(setItems);
  }, [repos, dataVersion, showRetired]);

  const add = async () => {
    await repos.gear.create({ name: name.trim(), kind, startDistance: (Number(start) || 0) * km, serviceEvery: Number(service) > 0 ? Number(service) * km : null, isPrimary: !items.some((g) => g.kind === kind && g.isPrimary) });
    setName('');
    setStart('');
    setService('');
    setAdding(false);
    dataChanged();
  };

  return (
    <Screen title="Gear" right={<IconButton icon={adding ? 'close' : 'add'} label={adding ? 'Cancel' : 'Add gear'} onPress={() => setAdding((a) => !a)} />}>
      {adding ? (
        <Card style={{ gap: spacing.sm }}>
          <Field label="Name" value={name} onChangeText={setName} placeholder="For example: Gravel bike" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {KINDS.map((k) => (
              <Chip key={k.kind} label={k.label} icon={k.icon} selected={kind === k.kind} onPress={() => setKind(k.kind)} />
            ))}
          </View>
          <Field label={`Distance already on it (${unit})`} value={start} onChangeText={setStart} keyboardType="numeric" />
          <Field label={`Service reminder every (${unit}, optional)`} value={service} onChangeText={setService} keyboardType="numeric" />
          <Button label="Add" onPress={add} disabled={!name.trim()} />
        </Card>
      ) : null}
      {items.length === 0 && !adding ? <Empty icon="build" title="No gear yet" body="Add a bike or shoes to track their distance and service reminders." /> : null}
      {items.map((g) => {
        const left = distanceToService(g);
        const k = KINDS.find((x) => x.kind === g.kind);
        return (
          <Card key={g.id} style={{ gap: spacing.sm, opacity: g.retired ? 0.6 : 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <T v="titleLg" style={{ flex: 1 }}>
                {g.name}
              </T>
              {g.isPrimary ? <Pill label="Default" tone="primary" /> : null}
              {g.retired ? <Pill label="Retired" tone="muted" /> : null}
              <ActionMenu
                title={g.name}
                label={`Options for ${g.name}`}
                size={36}
                actions={[
                  !g.isPrimary && !g.retired ? { key: 'default', label: 'Make it my default', icon: 'star-outline', onPress: () => void repos.gear.setPrimary(g.id).then(dataChanged) } : null,
                  g.serviceEvery ? { key: 'service', label: 'Mark as serviced', icon: 'build', hint: 'Starts the service distance again', onPress: () => void repos.gear.markServiced(g.id).then(dataChanged) } : null,
                  { key: 'retire', label: g.retired ? 'Bring back' : 'Retire', icon: g.retired ? 'unarchive' : 'archive', onPress: () => void repos.gear.setRetired(g.id, !g.retired).then(dataChanged) },
                  {
                    key: 'delete',
                    label: 'Delete',
                    icon: 'delete-outline',
                    danger: true,
                    onPress: () =>
                      Alert.alert(`Delete ${g.name}?`, 'Activities stay, but they no longer show this gear.', [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Delete', style: 'destructive', onPress: () => void repos.gear.delete(g.id).then(dataChanged) },
                      ]),
                  },
                ]}
              />
            </View>
            <StatRow
              items={[
                { label: 'Total', value: f.distance(g.totalDistance) },
                { label: 'Activities', value: String(g.activityCount) },
                { label: 'Next service', value: left == null ? '–' : left <= 0 ? 'Due now' : `in ${f.distance(left)}` },
              ]}
            />
            {left != null && left <= 0 ? <T tone="error">{`Service is due on your ${k?.label.toLowerCase() ?? 'gear'}.`}</T> : null}
            {left != null && left <= 0 ? <Chip label="Mark serviced" icon="build" onPress={() => repos.gear.markServiced(g.id).then(dataChanged)} /> : null}
          </Card>
        );
      })}
      <ToggleRow title="Show retired gear" value={showRetired} onChange={setShowRetired} />
    </Screen>
  );
}
