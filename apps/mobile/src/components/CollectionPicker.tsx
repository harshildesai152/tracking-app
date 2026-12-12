import type { Collection, CollectionItemType } from '@tracking/db';
import { spacing } from '@tracking/ui-tokens';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useApp } from '../state/app';
import { Button, Card, Chip, Field, T } from './ui';

/** Lists collections as chips; tapping one adds the item to it. */
export function CollectionPicker({ type, itemId, onDone }: { type: CollectionItemType; itemId: string; onDone: (name: string) => void }) {
  const { repos, dataChanged } = useApp();
  const [list, setList] = useState<Collection[]>([]);
  const [name, setName] = useState('');
  useEffect(() => {
    repos.collections.list().then(setList);
  }, [repos]);
  const add = async (id: string, n: string) => {
    await repos.collections.addItem(id, type, itemId);
    dataChanged();
    onDone(n);
  };
  return (
    <Card style={{ gap: spacing.sm }}>
      <T v="titleMd">Add to a collection</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {list.map((c) => (
          <Chip key={c.id} label={c.name} icon="folder-open" onPress={() => add(c.id, c.name)} />
        ))}
      </View>
      <Field label="Or create a new one" value={name} onChangeText={setName} placeholder="Collection name" />
      <Button
        label="Create and add"
        kind="tonal"
        compact
        disabled={!name.trim()}
        onPress={async () => {
          const id = await repos.collections.create(name.trim());
          await add(id, name.trim());
        }}
      />
    </Card>
  );
}
