import { radii, spacing } from '@tracking/ui-tokens';
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../state/app';
import { Button, T } from './ui';

/** A bottom sheet with a title, its options, and a Done button. */
export function Sheet({ open, onClose, title, children, doneLabel = 'Done' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; doneLabel?: string }) {
  const { colors: c } = useApp();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={st.backdrop} onPress={onClose} accessibilityLabel={`Close ${title}`} />
      <View style={[st.sheet, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant, paddingBottom: insets.bottom + spacing.md }]}>
        <ScrollView contentContainerStyle={{ gap: spacing.md }}>
          <T v="titleLg">{title}</T>
          {children}
          <Button label={doneLabel} kind={doneLabel === 'Done' ? 'primary' : 'outline'} onPress={onClose} />
        </ScrollView>
      </View>
    </Modal>
  );
}

/** A labelled group of chips or controls inside a sheet. */
export function SheetRow({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: spacing.xs }}>
      <T v="labelLg" tone="muted">
        {title}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' }}>{children}</View>
    </View>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.25)' },
  sheet: { maxHeight: '85%', borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md },
});
