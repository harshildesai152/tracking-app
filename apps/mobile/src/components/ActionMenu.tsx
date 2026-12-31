import { radii, spacing } from '@tracking/ui-tokens';
import { useState, type ReactNode } from 'react';
import { Animated, ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../state/app';
import { Icon, IconButton, T, type IconName } from './ui';
import { useModalAnim } from './motion';

export interface MenuAction {
  key: string;
  label: string;
  icon: IconName;
  onPress: () => void;
  /** A second line under the label, such as what the action needs. */
  hint?: string;
  /** Shown in the error colour, for delete and discard. */
  danger?: boolean;
  disabled?: boolean;
  loading?: boolean;
}

/**
 * A bottom sheet listing a page's less common actions, so the page itself keeps only the one
 * or two buttons people use most. Hidden actions (null or false) are left out.
 */
export function MenuSheet({
  open,
  onClose,
  title,
  actions,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  actions: Array<MenuAction | null | false | undefined>;
  children?: ReactNode;
}) {
  const { colors: c } = useApp();
  const insets = useSafeAreaInsets();
  const shown = actions.filter((a): a is MenuAction => !!a);
  const anim = useModalAnim(open);
  return (
    <Modal visible={anim.mounted} transparent animationType="none" onRequestClose={onClose}>
      <Animated.View style={[{ flex: 1 }, anim.backdrop]}>
      <Pressable style={st.backdrop} onPress={onClose} accessibilityLabel={`Close ${title}`} />
      </Animated.View>
      <Animated.View style={[st.sheet, anim.sheet, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant, paddingBottom: insets.bottom + spacing.md }]}>
        <View style={[st.grabber, { backgroundColor: c.outlineVariant }]} />
        <ScrollView contentContainerStyle={{ gap: spacing.xs }}>
          <T v="titleLg" style={{ paddingHorizontal: spacing.xs, paddingBottom: spacing.xs }}>
            {title}
          </T>
          {children}
          {shown.map((a) => {
            const tint = a.danger ? c.error : c.onSurface;
            return (
              <Pressable
                key={a.key}
                disabled={a.disabled || a.loading}
                accessibilityRole="button"
                accessibilityLabel={a.hint ? `${a.label}. ${a.hint}` : a.label}
                onPress={() => {
                  onClose();
                  // Let the sheet close first, so an alert or a new page isn't hidden behind it.
                  setTimeout(a.onPress, 250);
                }}
                style={({ pressed }) => [st.row, { backgroundColor: pressed ? c.surfaceContainer : 'transparent', opacity: a.disabled ? 0.45 : 1 }]}
              >
                <View style={[st.icon, { backgroundColor: a.danger ? c.errorContainer : c.surfaceContainer }]}>
                  {a.loading ? <ActivityIndicator size="small" color={tint} /> : <Icon name={a.icon} size={20} color={tint} />}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T v="bodyLg" style={{ color: tint }}>
                    {a.label}
                  </T>
                  {a.hint ? (
                    <T v="bodySm" tone="muted">
                      {a.hint}
                    </T>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

/** A "more" button that opens a MenuSheet with the given actions. */
export function ActionMenu({
  actions,
  title = 'More',
  label = 'More options',
  size = 40,
  filled,
}: {
  actions: Array<MenuAction | null | false | undefined>;
  title?: string;
  label?: string;
  size?: number;
  filled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton icon="more-vert" label={label} size={size} filled={filled} onPress={() => setOpen(true)} />
      <MenuSheet open={open} onClose={() => setOpen(false)} title={title} actions={actions} />
    </>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)' },
  sheet: { maxHeight: '85%', borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, paddingTop: spacing.sm },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.xs, borderRadius: radii.md, minHeight: 52 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
