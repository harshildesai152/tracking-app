import { spacing } from '@tracking/ui-tokens';
import { router, useSegments } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '../state/app';
import { useMusicBarPlace } from './MusicBar';
import { AmbientGlow } from './AmbientGlow';
import { IconButton, T } from './ui';

/** A page with the design's top bar: back button, title and optional actions. */
export function Screen({
  title,
  subtitle,
  back = true,
  right,
  children,
  scroll = true,
  contentStyle,
  footer,
}: {
  title?: string;
  subtitle?: string;
  back?: boolean;
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  footer?: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  // While the music bar sits below the page it already keeps clear of the phone's gesture bar.
  // Inside the bottom tabs, the tab bar already keeps clear of the gesture bar.
  const inTabs = (useSegments() as string[])[0] === '(tabs)';
  const musicPlace = useMusicBarPlace();
  const bottomInset = inTabs || musicPlace === 'page' ? 0 : insets.bottom;
  const body = scroll ? (
    <ScrollView contentContainerStyle={[s.content, contentStyle]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <AmbientGlow />
      {title !== undefined ? (
        <View style={[s.header, { paddingTop: insets.top + spacing.sm, borderBottomColor: 'transparent' }]}>
          {back ? <IconButton icon="arrow-back" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} size={36} /> : null}
          <View style={{ flex: 1, minWidth: 0 }}>
            <T v="headlineLg" numberOfLines={1}>
              {title}
            </T>
            {subtitle ? (
              <T v="bodySm" tone="muted" numberOfLines={1}>
                {subtitle}
              </T>
            ) : null}
          </View>
          {right}
        </View>
      ) : (
        <View style={{ height: insets.top }} />
      )}
      {body}
      {footer ? (
        <View style={[s.footer, { paddingBottom: bottomInset + spacing.md, backgroundColor: c.surfaceContainerLowest, borderTopColor: c.outlineVariant }]}>{footer}</View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.page,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  content: { padding: spacing.page, gap: spacing.lg, paddingBottom: spacing.section * 2 },
  footer: { paddingHorizontal: spacing.page, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, gap: spacing.sm },
});
