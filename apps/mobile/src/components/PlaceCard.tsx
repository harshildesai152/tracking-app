import { radii, spacing } from '@tracking/ui-tokens';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useApp } from '../state/app';
import { Button, Icon, IconButton, T } from './ui';

export interface PlaceCardAction {
  key: string;
  label: string;
  icon: Parameters<typeof Button>[0]['icon'];
  kind?: 'primary' | 'tonal' | 'outline';
  onPress: () => void;
}

/** The card for a place picked on the map: its name, address, how far it is from you, and what to do with it. */
export function PlaceCard({
  title,
  address,
  loading,
  distanceFromYou,
  actions,
  onClose,
}: {
  title: string;
  address: string | null;
  loading: boolean;
  distanceFromYou: string | null;
  actions: PlaceCardAction[];
  onClose: () => void;
}) {
  const { colors: c } = useApp();
  return (
    <View style={[s.card, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }]}>
      <View style={s.top}>
        <View style={[s.pin, { backgroundColor: c.primaryContainer }]}>
          <Icon name="place" size={22} color={c.onPrimaryContainer} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="titleLg" numberOfLines={1}>
            {title}
          </T>
          {distanceFromYou ? (
            <T v="bodySm" tone="primary">
              {distanceFromYou} from you
            </T>
          ) : null}
          {loading ? (
            <View style={s.row}>
              <ActivityIndicator size="small" color={c.primary} />
              <T v="bodySm" tone="muted">
                Finding the address
              </T>
            </View>
          ) : address ? (
            <T v="bodySm" tone="muted" numberOfLines={2}>
              {address}
            </T>
          ) : null}
        </View>
        <IconButton icon="close" label="Close" size={32} onPress={onClose} />
      </View>
      <View style={s.actions}>
        {actions.map((a) => (
          <Button key={a.key} label={a.label} icon={a.icon} kind={a.kind ?? 'tonal'} compact onPress={a.onPress} style={{ flexGrow: 1 }} />
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.xl, borderRadius: radii.xl, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, gap: spacing.md, elevation: 6, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  top: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  pin: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
