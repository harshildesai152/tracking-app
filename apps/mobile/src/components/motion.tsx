import { createContext, useContext, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Animated, Easing, LayoutAnimation, Platform, UIManager, useWindowDimensions, View } from 'react-native';

/**
 * Design D motion helpers: scroll-driven reveal for cards, smooth open and close for sheets and
 * pop-ups, and a soft resize when a section expands or collapses.
 */

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

/** Call just before showing or hiding a section, so the page eases to its new size. */
export function animateNext() {
  LayoutAnimation.configureNext({
    duration: 260,
    create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
    update: { type: LayoutAnimation.Types.spring, springDamping: 0.85 },
    delete: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
  });
}

/** The page's scroll position, shared with the cards inside it. */
export interface ScrollInfo {
  y: Animated.Value;
  content: React.RefObject<ComponentRef<typeof View> | null>;
}
export const ScrollCtx = createContext<ScrollInfo | null>(null);

/**
 * A card that starts below the screen fades and rises in as it scrolls into view. Cards that are
 * already on screen rise in once when the page opens. Outside a scrolling page it only rises in.
 */
export function useReveal(delay = 0) {
  const scroll = useContext(ScrollCtx);
  const { height: vh } = useWindowDimensions();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const mount = useRef(new Animated.Value(0)).current;
  const [top, setTop] = useState<number | null>(null);
  useEffect(() => {
    Animated.timing(mount, { toValue: 1, duration: 320, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [mount, delay]);
  const onLayout = () => {
    const node = ref.current;
    const content = scroll?.content.current;
    if (!node || !content || top !== null) return;
    try {
      node.measureLayout(content, (_x: number, y: number) => setTop(y), () => undefined);
    } catch {
      // Measuring isn't possible here; the card simply rises in on open.
    }
  };
  // Only cards that start below the first screen get the scroll reveal.
  const below = scroll && top !== null && top > vh * 0.85;
  const v: Animated.AnimatedInterpolation<number> | Animated.Value = below
    ? scroll.y.interpolate<number>({ inputRange: [top - vh, top - vh + 140], outputRange: [0, 1], extrapolate: 'clamp' })
    : mount;
  const k = v as Animated.Value;
  const style = {
    opacity: v,
    transform: [
      { translateY: k.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
      { scale: k.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) },
    ],
  };
  return { ref, onLayout, style };
}

/**
 * Open and close for a sheet or pop-up. The Modal stays mounted until the close finishes, the
 * backdrop fades, a sheet springs up from the bottom and a pop-up scales in.
 */
export function useModalAnim(open: boolean) {
  const [mounted, setMounted] = useState(open);
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (open) {
      setMounted(true);
      Animated.spring(v, { toValue: 1, useNativeDriver: true, damping: 20, stiffness: 190, mass: 0.9 }).start();
    } else {
      Animated.timing(v, { toValue: 0, duration: 180, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [open, v]);
  return {
    mounted,
    backdrop: { opacity: v },
    sheet: { transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [500, 0] }) }] },
    pop: { opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] },
  };
}

/** A vertical scroll page whose cards fade and rise in as they scroll into view. */
export function RevealScrollView({ children, contentContainerStyle }: { children: React.ReactNode; contentContainerStyle?: import('react-native').StyleProp<import('react-native').ViewStyle> }) {
  const y = useRef(new Animated.Value(0)).current;
  const content = useRef<ComponentRef<typeof View>>(null);
  const ctx = useRef({ y, content }).current;
  return (
    <ScrollCtx.Provider value={ctx}>
      <Animated.ScrollView onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true })} scrollEventThrottle={16} keyboardShouldPersistTaps="handled">
        <View ref={content} collapsable={false} style={contentContainerStyle}>
          {children}
        </View>
      </Animated.ScrollView>
    </ScrollCtx.Provider>
  );
}
