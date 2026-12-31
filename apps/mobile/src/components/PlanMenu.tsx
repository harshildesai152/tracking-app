import { radii, spacing } from '@tracking/ui-tokens';
import { Animated, Modal, Pressable, StyleSheet } from 'react-native';
import { useModalAnim } from './motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../state/app';
import { Icon, T, type IconName } from './ui';

export interface PlanMenuItem {
  key: string;
  label: string;
  icon: IconName;
  onPress: () => void;
  disabled?: boolean;
  /** Shows a tick, for on/off items. */
  checked?: boolean;
  danger?: boolean;
}

/** The drop-down menu on the Plan screen. */
export function PlanMenu({ open, onClose, items }: { open: boolean; onClose: () => void; items: PlanMenuItem[] }) {
  const { colors: c } = useApp();
  const insets = useSafeAreaInsets();
  const anim = useModalAnim(open);
  return (
    <Modal visible={anim.mounted} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel="Close menu">
        <Animated.View style={[s.menu, anim.pop, { transformOrigin: 'top right' }, { top: insets.top + 52, backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }]}>
          {items.map((it) => {
            const color = it.disabled ? c.outline : it.danger ? c.error : c.onSurface;
            return (
              <Pressable
                key={it.key}
                disabled={it.disabled}
                onPress={() => {
                  onClose();
                  it.onPress();
                }}
                style={({ pressed }) => [s.item, pressed && { backgroundColor: c.surfaceContainerHigh }]}
                accessibilityRole="menuitem"
                accessibilityState={{ disabled: !!it.disabled, ...(it.checked !== undefined ? { checked: it.checked } : {}) }}
              >
                <Icon name={it.icon} size={20} color={color} />
                <T style={{ flex: 1, color }}>{it.label}</T>
                {it.checked !== undefined ? <Icon name={it.checked ? 'toggle-on' : 'toggle-off'} size={28} color={it.checked ? c.primary : c.outline} /> : null}
              </Pressable>
            );
          })}
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.15)' },
  menu: { position: 'absolute', right: spacing.md, minWidth: 240, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.xs, elevation: 8, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
});
