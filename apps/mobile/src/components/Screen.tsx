import { spacing } from '@tracking/ui-tokens';
import { router, useSegments } from 'expo-router';
import { useRef, type ComponentRef, type ReactNode } from 'react';
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useColors } from '../state/app';
import { useMusicBarPlace } from './MusicBar';
import { AmbientGlow } from './AmbientGlow';
import { ScrollCtx } from './motion';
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
  fab,
}: {
  title?: string;
  subtitle?: string;
  back?: boolean;
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  footer?: ReactNode;
  /** A main button that floats at the bottom, where the thumb rests. */
  fab?: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  // While the music bar sits below the page it already keeps clear of the phone's gesture bar.
  // Inside the bottom tabs, the tab bar already keeps clear of the gesture bar.
  const inTabs = (useSegments() as string[])[0] === '(tabs)';
  const musicPlace = useMusicBarPlace();
  const bottomInset = inTabs || musicPlace === 'page' ? 0 : insets.bottom;
  // Design D: the page scroll drives the cards' fade-in and shrinks the title as you scroll.
  const y = useRef(new Animated.Value(0)).current;
  const content = useRef<ComponentRef<typeof View>>(null);
  const ctx = useRef({ y, content }).current;
  const titleScale = y.interpolate({ inputRange: [0, 80], outputRange: [1, 0.82], extrapolate: 'clamp' });
  const titleShift = y.interpolate({ inputRange: [0, 80], outputRange: [0, -4], extrapolate: 'clamp' });
  const shade = y.interpolate({ inputRange: [0, 40], outputRange: [0, 1], extrapolate: 'clamp' });
  const body = scroll ? (
    <ScrollCtx.Provider value={ctx}>
      <Animated.ScrollView
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true })}
        scrollEventThrottle={16}
        decelerationRate="normal"
        keyboardShouldPersistTaps="handled"
      >
        <View ref={content} collapsable={false} style={[s.content, contentStyle]}>
          {children}
        </View>
      </Animated.ScrollView>
    </ScrollCtx.Provider>
  ) : (
    <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <AmbientGlow />
      {title !== undefined ? (
        <View style={[s.header, { paddingTop: insets.top + spacing.sm, borderBottomColor: 'transparent' }]}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.surface, opacity: scroll ? shade : 0, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.outlineVariant }]} />
          {back ? <IconButton icon="arrow-back" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} size={36} /> : null}
          <Animated.View style={{ flex: 1, minWidth: 0, transformOrigin: 'left center', transform: [{ translateY: titleShift }, { scale: titleScale }] }}>
            <T v="headlineLg" numberOfLines={1}>
              {title}
            </T>
            {subtitle ? (
              <T v="bodySm" tone="muted" numberOfLines={1}>
                {subtitle}
              </T>
            ) : null}
          </Animated.View>
          {right}
        </View>
      ) : (
        <View style={{ height: insets.top }} />
      )}
      {body}
      {fab ? (
        <>
          {/* A soft fade under the button so the page slides away under it instead of being cut by it. */}
          <Svg pointerEvents="none" width="100%" height={FAB_FADE + bottomInset} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
            <Defs>
              <LinearGradient id="fabFade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={c.surface} stopOpacity={0} />
                <Stop offset="0.6" stopColor={c.surface} stopOpacity={0.85} />
                <Stop offset="1" stopColor={c.surface} stopOpacity={1} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#fabFade)" />
          </Svg>
          <View pointerEvents="box-none" style={{ position: 'absolute', left: spacing.xl, right: spacing.xl, bottom: spacing.md + bottomInset }}>
            {fab}
          </View>
        </>
      ) : null}
      {footer ? (
        <View style={[s.footer, { paddingBottom: bottomInset + spacing.md, backgroundColor: c.surfaceContainerLowest, borderTopColor: c.outlineVariant }]}>{footer}</View>
      ) : null}
    </View>
  );
}

const FAB_FADE = 88;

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
