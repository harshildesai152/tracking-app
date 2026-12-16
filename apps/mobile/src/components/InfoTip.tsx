import { radii, spacing } from '@tracking/ui-tokens';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useApp } from '../state/app';
import { Button, Icon, T } from './ui';

/**
 * A small "i" that opens a short explanation in a pop-up, so the page itself keeps only what
 * you act on. Pass the text as children (a string or your own lines).
 */
export function InfoTip({ title, children, size = 20, color }: { title: string; children: ReactNode; size?: number; color?: string }) {
  const { colors: c } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`About ${title}`} style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
        <Icon name="info-outline" size={size} color={color ?? c.onSurfaceVariant} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={st.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Close">
          <Pressable style={[st.card, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }]} onPress={() => undefined}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <View style={[st.badge, { backgroundColor: c.primaryContainer }]}>
                <Icon name="info-outline" size={20} color={c.onPrimaryContainer} />
              </View>
              <T v="titleMd" style={{ flex: 1 }}>
                {title}
              </T>
            </View>
            {typeof children === 'string' ? <T v="bodyMd">{children}</T> : children}
            <Button label="Got it" kind="tonal" onPress={() => setOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: spacing.lg },
  card: { borderRadius: radii.xl, borderWidth: StyleSheet.hairlineWidth, padding: spacing.lg, gap: spacing.md },
  badge: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
