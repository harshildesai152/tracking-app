import { radii, spacing } from '@tracking/ui-tokens';
import type { Href } from 'expo-router';
import { router } from 'expo-router';
import { Children, Fragment, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useColors } from '../state/app';
import { InfoTip } from './InfoTip';
import { type IconName, ListRow, T } from './ui';

/** A titled, rounded group of settings rows with thin lines between them. A note sits behind an (i). */
export function SettingsGroup({ title, children, note }: { title?: string; children: ReactNode; note?: string }) {
  const c = useColors();
  const items = Children.toArray(children).filter(Boolean);
  return (
    <View style={{ gap: spacing.sm }}>
      {title ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm }}>
          <T v="titleLg" style={{ flexShrink: 1 }}>
            {title}
          </T>
          {note ? <InfoTip title={title}>{note}</InfoTip> : null}
        </View>
      ) : null}
      {/* Design D: each row is its own rounded pill, with a little space between them. */}
      <View style={{ gap: spacing.sm }}>
        {items.map((child, i) => (
          <Fragment key={i}>
            <View style={[st.group, { backgroundColor: c.surfaceContainerLowest }]}>{child}</View>
          </Fragment>
        ))}
      </View>
      {note && !title ? (
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <InfoTip title="About this">{note}</InfoTip>
        </View>
      ) : null}
    </View>
  );
}

/** One row in a settings group that opens another screen. */
export function LinkRow({ icon, title, subtitle, href }: { icon: IconName; title: string; subtitle?: string; href: Href }) {
  return <ListRow icon={icon} title={title} {...(subtitle ? { subtitle } : {})} onPress={() => router.push(href)} />;
}

const st = StyleSheet.create({
  group: { borderRadius: radii.lg, paddingHorizontal: spacing.md },
});
