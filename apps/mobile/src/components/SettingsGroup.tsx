import { radii, spacing } from '@tracking/ui-tokens';
import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { Children, Fragment, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useColors } from '../state/app';
import { type IconName, ListRow, T } from './ui';

/** A titled, rounded group of settings rows with thin lines between them. */
export function SettingsGroup({ title, children, note }: { title?: string; children: ReactNode; note?: string }) {
  const c = useColors();
  const items = Children.toArray(children).filter(Boolean);
  return (
    <View style={{ gap: spacing.sm }}>
      {title ? (
        <T v="titleLg" style={{ marginTop: spacing.sm }}>
          {title}
        </T>
      ) : null}
      <View style={[st.group, { backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }]}>
        {items.map((child, i) => (
          <Fragment key={i}>
            {i > 0 ? <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.outlineVariant, marginLeft: 56 }} /> : null}
            {child}
          </Fragment>
        ))}
      </View>
      {note ? (
        <T v="bodySm" tone="muted">
          {note}
        </T>
      ) : null}
    </View>
  );
}

/** One row in a settings group that opens another screen. */
export function LinkRow({ icon, title, subtitle, href }: { icon: IconName; title: string; subtitle?: string; href: Href }) {
  return <ListRow icon={icon} title={title} {...(subtitle ? { subtitle } : {})} onPress={() => router.push(href)} />;
}

const st = StyleSheet.create({
  group: { borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.md },
});
