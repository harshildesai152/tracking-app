import type { Activity, Collection, RouteSummary, SavedPlace } from '@tracking/db';
import { spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { ActionMenu } from '../../components/ActionMenu';
import { ActivityRow, RouteRow } from '../../components/RouteRow';
import { Screen } from '../../components/Screen';
import { Button, Card, Empty, Field, IconButton, ListRow, StatRow } from '../../components/ui';
import { useFormat } from '../../lib/format';
import { useApp } from '../../state/app';

type Item = { type: 'route'; r: RouteSummary } | { type: 'activity'; a: Activity } | { type: 'place'; p: SavedPlace };

export default function CollectionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repos, dataVersion, dataChanged } = useApp();
  const f = useFormat();
  const [col, setCol] = useState<Collection | null | undefined>(undefined);
  const [items, setItems] = useState<Item[]>([]);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');

  useEffect(() => {
    (async () => {
      const c = (await repos.collections.list()).find((x) => x.id === id) ?? null;
      setCol(c);
      if (!c) return;
      setName(c.name);
      setDesc(c.description);
      const refs = await repos.collections.items(id);
      const routes = await repos.routes.list({ limit: 1000 });
      const out: Item[] = [];
      for (const ref of refs) {
        if (ref.type === 'route') {
          const r = routes.find((x) => x.id === ref.id);
          if (r) out.push({ type: 'route', r });
        } else if (ref.type === 'activity') {
          const a = await repos.activities.get(ref.id);
          if (a) out.push({ type: 'activity', a });
        } else {
          const p = await repos.places.get(ref.id);
          if (p) out.push({ type: 'place', p });
        }
      }
      setItems(out);
    })();
  }, [id, repos, dataVersion]);

  if (col === undefined) return <Screen title="Collection">{null}</Screen>;
  if (col === null)
    return (
      <Screen title="Collection">
        <Empty icon="folder-open" title="Collection not found" />
      </Screen>
    );

  const dist = items.reduce((n, i) => n + (i.type === 'route' ? i.r.distance : i.type === 'activity' ? i.a.distance : 0), 0);
  const gain = items.reduce((n, i) => n + (i.type === 'route' ? i.r.gain : i.type === 'activity' ? i.a.gain : 0), 0);
  const remove = (type: Item['type'], itemId: string) => repos.collections.removeItem(col.id, type, itemId).then(dataChanged);

  return (
    <Screen title={col.name} subtitle={col.description || undefined} right={
        <ActionMenu
          title={col.name}
          label="Collection options"
          actions={[
            { key: 'edit', label: editing ? 'Stop editing' : 'Edit name and description', icon: 'edit', onPress: () => setEditing((e) => !e) },
            {
              key: 'delete',
              label: 'Delete collection',
              icon: 'delete-outline',
              danger: true,
              hint: 'Its routes, activities and places stay',
              onPress: () =>
                Alert.alert(`Delete ${col.name}?`, 'Only the collection is deleted. Its routes, activities and places stay.', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                      await repos.collections.delete(col.id);
                      dataChanged();
                      router.back();
                    },
                  },
                ]),
            },
          ]}
        />
      }>
      {editing ? (
        <Card style={{ gap: spacing.sm }}>
          <Field label="Name" value={name} onChangeText={setName} />
          <Field label="Description" value={desc} onChangeText={setDesc} multiline />
          <Button
            label="Save"
            disabled={!name.trim()}
            onPress={async () => {
              await repos.collections.rename(col.id, name.trim(), desc);
              setEditing(false);
              dataChanged();
            }}
          />
        </Card>
      ) : null}
      <StatRow
        items={[
          { label: 'Items', value: String(items.length) },
          { label: 'Distance', value: f.distance(dist) },
          { label: 'Climb', value: f.elevation(gain) },
        ]}
      />
      {items.length === 0 ? <Empty icon="folder-open" title="Empty collection" body="Open a route, activity or place and choose Add to collection." /> : null}
      {items.map((i) => (
        <View key={`${i.type}-${i.type === 'route' ? i.r.id : i.type === 'activity' ? i.a.id : i.p.id}`} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}>
            {i.type === 'route' ? <RouteRow r={i.r} /> : i.type === 'activity' ? <ActivityRow a={i.a} /> : <ListRow icon="place" title={i.p.name} subtitle={i.p.notes} onPress={() => router.push(`/place/new?id=${i.p.id}`)} />}
          </View>
          <IconButton icon="close" label="Remove from collection" size={32} onPress={() => remove(i.type, i.type === 'route' ? i.r.id : i.type === 'activity' ? i.a.id : i.p.id)} />
        </View>
      ))}
    </Screen>
  );
}
