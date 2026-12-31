import { MaterialIcons } from '@expo/vector-icons';
import { fontFamilies, radii, spacing, typography, type ColorScheme, type TypeVariant } from '@tracking/ui-tokens';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useApp, useColors } from '../state/app';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useReveal } from './motion';

export type IconName = ComponentProps<typeof MaterialIcons>['name'];

const FONT_FILES: Record<string, Record<string, string>> = {
  headline: { '600': 'MonaSans_600SemiBold', '700': 'MonaSans_700Bold', '800': 'MonaSans_800ExtraBold' },
  body: { '400': 'Commissioner_400Regular', '500': 'Commissioner_500Medium', '600': 'Commissioner_600SemiBold', '700': 'Commissioner_700Bold' },
  mono: { '500': 'SourceCodePro_500Medium', '600': 'SourceCodePro_600SemiBold' },
};

export function typeStyle(variant: TypeVariant): TextStyle {
  const t = typography[variant];
  const files = FONT_FILES[t.family] ?? {};
  return {
    fontSize: t.fontSize,
    lineHeight: t.lineHeight,
    letterSpacing: t.letterSpacing,
    fontFamily: files[t.fontWeight] ?? Object.values(files)[0] ?? fontFamilies.body,
    fontVariant: t.family === 'mono' ? ['tabular-nums'] : undefined,
  };
}

type Tone = 'default' | 'muted' | 'primary' | 'secondary' | 'tertiary' | 'error' | 'inverse' | 'onPrimary';

export function toneColor(c: ColorScheme, tone: Tone): string {
  switch (tone) {
    case 'muted':
      return c.onSurfaceVariant;
    case 'primary':
      return c.primary;
    case 'secondary':
      return c.secondary;
    case 'tertiary':
      return c.tertiary;
    case 'error':
      return c.error;
    case 'inverse':
      return c.inverseOnSurface;
    case 'onPrimary':
      return c.onPrimary;
    default:
      return c.onSurface;
  }
}

export function T({
  v = 'bodyMd',
  tone = 'default',
  style,
  children,
  numberOfLines,
  selectable,
  adjustsFontSizeToFit,
  minimumFontScale,
}: {
  v?: TypeVariant;
  tone?: Tone;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  numberOfLines?: number;
  selectable?: boolean;
  /** Shrink the text to fit one line instead of cutting it off. */
  adjustsFontSizeToFit?: boolean;
  minimumFontScale?: number;
}) {
  const c = useColors();
  return (
    <Text style={[typeStyle(v), { color: toneColor(c, tone) }, style]} numberOfLines={numberOfLines} selectable={selectable} adjustsFontSizeToFit={adjustsFontSizeToFit} minimumFontScale={minimumFontScale}>
      {children}
    </Text>
  );
}

export function Icon({ name, size = 20, color, style }: { name: IconName; size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  const c = useColors();
  return <MaterialIcons name={name} size={size} color={color ?? c.onSurface} style={style} />;
}

type ButtonKind = 'primary' | 'secondary' | 'tonal' | 'outline' | 'danger' | 'ghost';

export function Button({
  label,
  onPress,
  kind = 'primary',
  icon,
  disabled,
  loading,
  style,
  compact,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const bg = {
    primary: c.primary,
    secondary: c.secondary,
    tonal: c.surfaceContainerHigh,
    outline: 'transparent',
    danger: c.error,
    ghost: 'transparent',
  }[kind];
  const fg = {
    primary: c.onPrimary,
    secondary: c.onSecondary,
    tonal: c.primary,
    outline: c.onSurface,
    danger: c.onError,
    ghost: c.primary,
  }[kind];
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!off }}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        { backgroundColor: bg, opacity: off ? 0.5 : pressed ? 0.85 : 1 },
        kind === 'outline' && { borderWidth: 1, borderColor: c.outline },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon name={icon} size={compact ? 18 : 20} color={fg} /> : null}
      <Text style={[typeStyle(compact ? 'labelMd' : 'labelLg'), { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  size = 40,
  filled,
  disabled,
  style,
  color,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  size?: number;
  filled?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  color?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: filled ? c.primary : c.surfaceContainerLowest,
          borderWidth: filled ? 0 : StyleSheet.hairlineWidth,
          borderColor: c.outlineVariant,
          opacity: disabled ? 0.4 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} color={color ?? (filled ? c.onPrimary : c.onSurface)} />
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  icon,
  iconColor,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  iconColor?: string;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? c.primary : c.surfaceContainerLowest,
          borderColor: selected ? c.primary : c.outlineVariant,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      {icon ? <Icon name={icon} size={16} color={selected ? c.onPrimary : (iconColor ?? c.primary)} /> : null}
      <Text style={[typeStyle('labelMd'), { color: selected ? c.onPrimary : c.onSurface }]}>{label}</Text>
    </Pressable>
  );
}

export function Pill({ icon, label, tone = 'tertiary', inverse }: { icon?: IconName; label: string; tone?: 'primary' | 'tertiary' | 'secondary' | 'muted'; inverse?: boolean }) {
  const c = useColors();
  const fg = inverse ? c.inverseOnSurface : { primary: c.primary, tertiary: c.tertiary, secondary: c.secondary, muted: c.onSurfaceVariant }[tone];
  return (
    <View
      style={[
        styles.pill,
        inverse
          ? { backgroundColor: c.inverseSurface }
          : { backgroundColor: c.surfaceContainer, borderColor: c.outlineVariant, borderWidth: StyleSheet.hairlineWidth },
      ]}
    >
      {icon ? <Icon name={icon} size={15} color={inverse ? c.inversePrimary : fg} /> : null}
      <Text style={[typeStyle('labelMd'), { color: fg }]}>{label}</Text>
    </View>
  );
}

/** Solid cards with a faint green edge and a soft shadow, so they lift off the page. */
export function useGlass(): ViewStyle {
  const { colors: c, dark } = useApp();
  return dark
    ? { backgroundColor: c.surfaceContainerLowest, borderWidth: 1, borderColor: 'rgba(74,222,128,0.08)', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 3 }
    : { backgroundColor: c.surfaceContainerLowest, shadowColor: '#1B1B2F', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 2 };
}

/** Build 104: content that rises in softly when it first shows. */
export function useEnter(delay = 0) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 280, delay, useNativeDriver: true }).start();
  }, [v, delay]);
  return { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] };
}

// Size and place keys of a card's style. When the card can be pressed, these go on the outer
// wrapper so the card still fills its share of a row; the rest goes on the card itself.
const OUTER_KEYS = ['flex', 'flexGrow', 'flexShrink', 'flexBasis', 'width', 'minWidth', 'maxWidth', 'height', 'minHeight', 'maxHeight', 'alignSelf', 'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginHorizontal', 'marginVertical', 'position', 'top', 'bottom', 'left', 'right'] as const;
function splitCardStyle(style: StyleProp<ViewStyle>): { outer: ViewStyle; inner: ViewStyle } {
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>;
  const outer: Record<string, unknown> = {};
  const inner: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(flat)) ((OUTER_KEYS as readonly string[]).includes(k) ? outer : inner)[k] = v;
  return { outer: outer as ViewStyle, inner: inner as ViewStyle };
}

export function Card({ children, style, onPress, accessibilityLabel }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accessibilityLabel?: string }) {
  const glass = useGlass();
  const reveal = useReveal();
  const base = [styles.card, glass, style];
  if (!onPress)
    return (
      <Animated.View ref={reveal.ref} onLayout={reveal.onLayout} style={[base, reveal.style]}>
        {children}
      </Animated.View>
    );
  const { outer, inner } = splitCardStyle(style);
  return (
    <Animated.View ref={reveal.ref} onLayout={reveal.onLayout} style={[outer, reveal.style]}>
      <PressScale onPress={onPress} accessibilityLabel={accessibilityLabel} wrapStyle={{ flexGrow: 1 }} style={[styles.card, glass, inner, { flexGrow: 1 }]}>
        {children}
      </PressScale>
    </Animated.View>
  );
}

/** A pressable that sinks a little under the finger and springs back. */
export function PressScale({ children, onPress, style, wrapStyle, accessibilityLabel }: { children: ReactNode; onPress: () => void; style?: StyleProp<ViewStyle>; wrapStyle?: StyleProp<ViewStyle>; accessibilityLabel?: string }) {
  const v = useRef(new Animated.Value(1)).current;
  const to = (x: number) => Animated.spring(v, { toValue: x, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  return (
    <Pressable style={wrapStyle} onPress={onPress} onPressIn={() => to(0.97)} onPressOut={() => to(1)} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
      <Animated.View style={[style, { transform: [{ scale: v }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/** The top card's colours: white with ink text on the dark theme, ink with white text on the light one. */
export function useHeroInk() {
  const { dark } = useApp();
  // Green look: a deep green card with a soft glow on both themes, white text on it.
  return dark ? { bg: '#123222', ink: '#FFFFFF', soft: '#9FC2AC', track: '#1E4430' } : { bg: '#0B2416', ink: '#FFFFFF', soft: '#9FC2AC', track: '#1E4430' };
}

/**
 * The big top card of a main page: deep green with a soft glow and white text,
 * with the page's main number large and its decimals or unit smaller and lighter.
 */
export function HeroCard({
  label,
  value,
  small,
  note,
  right,
  children,
}: {
  label: string;
  value: string;
  small?: string;
  note?: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
}) {
  const { bg, ink, soft } = useHeroInk();
  const reveal = useReveal();
  return (
    <Animated.View ref={reveal.ref} onLayout={reveal.onLayout} style={[styles.hero, { backgroundColor: bg, overflow: 'hidden' }, reveal.style]}>
      <GreenGlow />
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm }}>
        <T v="bodySm" style={{ color: soft }}>
          {label}
        </T>
        {right}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' }}>
        <T v="displayLg" style={{ color: ink }} numberOfLines={1}>
          {value}
        </T>
        {small ? (
          <T v="headlineMd" style={{ color: soft, marginLeft: 2 }}>
            {small}
          </T>
        ) : null}
      </View>
      {note ? (typeof note === 'string' ? <T v="labelMd" style={{ color: ink }}>{note}</T> : note) : null}
      {children}
    </Animated.View>
  );
}

/** A thick progress bar for the top card; it fills with a spring when the page opens. */
export function HeroBar({ fraction }: { fraction: number }) {
  const v = useRef(new Animated.Value(0)).current;
  const f = Math.max(0, Math.min(1, fraction));
  useEffect(() => {
    Animated.spring(v, { toValue: f, useNativeDriver: false, speed: 6, bounciness: 4 }).start();
  }, [f, v]);
  return (
    <View style={{ height: 12, borderRadius: 6, backgroundColor: '#1E4430', overflow: 'hidden', marginTop: spacing.xs }}>
      <Animated.View style={{ height: 12, borderRadius: 6, backgroundColor: '#4ADE80', width: v.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
    </View>
  );
}

/** A soft green light in the top corner of a card. */
export function GreenGlow({ at = 'top' }: { at?: 'top' | 'corner' }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="gg" cx={at === 'top' ? '50%' : '100%'} cy="0%" rx="80%" ry="90%">
            <Stop offset="0" stopColor="#4ADE80" stopOpacity={0.35} />
            <Stop offset="1" stopColor="#4ADE80" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#gg)" />
      </Svg>
    </View>
  );
}

/** Split a figure like "42.8 km" into the big part and the smaller decimals and unit. */
export function splitFigure(text: string): { value: string; small: string } {
  const m = /^(-?[\d,\s]*\d)(.*)$/.exec(text.trim());
  if (!m) return { value: text, small: '' };
  return { value: m[1]!, small: m[2]! };
}

/** A bold coloured tile with a label, a figure and a line under it. */
export function Tile({ label, value, sub, color = 'lime', onPress, style }: { label: string; value: string; sub?: string; color?: 'lime' | 'lavender' | 'mint' | 'plain'; onPress?: () => void; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  const bg = color === 'lime' ? c.primaryContainer : color === 'lavender' ? c.secondaryContainer : color === 'mint' ? c.tertiaryContainer : c.surfaceContainer;
  const ink = color === 'plain' ? c.onSurface : color === 'lime' ? '#04140A' : '#06301A';
  const reveal = useReveal(60);
  const body = (
    <>
      <T v="labelMd" style={{ color: ink }}>
        {label}
      </T>
      <T v="headlineLg" style={{ color: ink }} numberOfLines={1}>
        {value}
      </T>
      {sub ? (
        <T v="bodySm" style={{ color: ink, opacity: 0.75 }} numberOfLines={1}>
          {sub}
        </T>
      ) : null}
    </>
  );
  return (
    <Animated.View ref={reveal.ref} onLayout={reveal.onLayout} style={[{ flex: 1, minWidth: 0 }, reveal.style, style]}>
      {onPress ? (
        <PressScale onPress={onPress} accessibilityLabel={`${label}: ${value}`} wrapStyle={{ flexGrow: 1 }} style={[styles.tile, { backgroundColor: bg, flexGrow: 1 }]}>
          {body}
        </PressScale>
      ) : (
        <View style={[styles.tile, { backgroundColor: bg, flexGrow: 1 }]}>{body}</View>
      )}
    </Animated.View>
  );
}

/** Three telemetry figures side by side, as in the planner sheet. */
export function StatRow({ items, style }: { items: Array<{ label: string; value: string }>; style?: StyleProp<ViewStyle> }) {
  const glass = useGlass();
  const c = useColors();
  return (
    <View style={[styles.statRow, glass, style]}>
      {items.map((it, i) => (
        <View key={it.label} style={[styles.statCell, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.outlineVariant, paddingLeft: spacing.md }]}>
          <T v="labelMd" tone="muted">
            {it.label}
          </T>
          <T v="headlineSm" numberOfLines={1}>
            {it.value}
          </T>
        </View>
      ))}
    </View>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <T v="titleMd">{children}</T>
      {right}
    </View>
  );
}

export function ListRow({
  icon,
  iconColor,
  title,
  subtitle,
  onPress,
  right,
  leading,
}: {
  icon?: IconName;
  iconColor?: string;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: ReactNode;
  leading?: ReactNode;
}) {
  const c = useColors();
  const content = (
    <>
      {leading ?? (icon ? (
        <View style={[styles.rowIcon, { backgroundColor: iconColor ?? c.surfaceContainerHigh }]}>
          <Icon name={icon} size={18} color={iconColor ? '#FFFFFF' : c.onSurface} />
        </View>
      ) : null)}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v="titleMd" numberOfLines={2}>
          {title}
        </T>
        {subtitle ? (
          <T v="bodySm" tone="muted" numberOfLines={2}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {right ?? (onPress ? <Icon name="chevron-right" color={c.onSurfaceVariant} /> : null)}
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      {content}
    </Pressable>
  );
}

export function ToggleRow({ title, subtitle, value, onChange, icon }: { title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void; icon?: IconName }) {
  const c = useColors();
  return (
    <ListRow
      {...(icon ? { icon } : {})}
      title={title}
      {...(subtitle ? { subtitle } : {})}
      right={
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{ true: c.primary, false: c.surfaceContainerHighest }}
          thumbColor={c.surfaceContainerLowest}
          accessibilityLabel={title}
        />
      }
    />
  );
}

/** Build 104: the chosen option sits on an orange pill that glides between options, with a light tick. */
export function Segmented<K extends string>({ options, value, onChange }: { options: Array<{ key: K; label: string; icon?: IconName }>; value: K; onChange: (k: K) => void }) {
  const c = useColors();
  const glass = useGlass();
  const [w, setW] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.key === value));
  const x = useRef(new Animated.Value(index)).current;
  useEffect(() => {
    Animated.spring(x, { toValue: index, useNativeDriver: true, speed: 20, bounciness: 4 }).start();
  }, [index, x]);
  const cell = options.length ? (w - 6) / options.length : 0;
  return (
    <View style={[styles.segmented, glass]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {cell > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={{ position: 'absolute', top: 3, bottom: 3, left: 3, width: cell, borderRadius: radii.full, backgroundColor: c.primary, transform: [{ translateX: Animated.multiply(x, cell) }] }}
        />
      ) : null}
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => {
              if (!on) void Haptics.selectionAsync().catch(() => {});
              onChange(o.key);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={styles.segment}
          >
            {o.icon ? <Icon name={o.icon} size={16} color={on ? c.onPrimary : c.onSurfaceVariant} /> : null}
            <Text style={[typeStyle('labelMd'), { color: on ? c.onPrimary : c.onSurfaceVariant }]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Build 104: a number that rolls up to its new value instead of jumping. */
export function RollNumber({ value, format = (n) => String(Math.round(n)), v = 'displayLg', style }: { value: number; format?: (n: number) => string; v?: TypeVariant; style?: StyleProp<TextStyle> }) {
  const c = useColors();
  const anim = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = anim.addListener(({ value: n }) => setShown(n));
    Animated.timing(anim, { toValue: value, duration: 700, useNativeDriver: false }).start();
    return () => anim.removeListener(id);
  }, [value, anim]);
  return <Text style={[typeStyle(v), { color: c.onSurface, fontVariant: ['tabular-nums'] }, style]}>{format(shown)}</Text>;
}

/** Build 104: a soft pulsing block that stands in for content while it loads. */
export function Skeleton({ height = 16, width = '100%', radius = radii.base }: { height?: number; width?: number | `${number}%`; radius?: number }) {
  const c = useColors();
  const v = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 0.9, duration: 700, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.View style={{ height, width, borderRadius: radius, backgroundColor: c.surfaceContainerHigh, opacity: v }} />;
}

export function Field({ label, style, ...props }: TextInputProps & { label: string }) {
  const c = useColors();
  return (
    <View style={{ gap: spacing.xs }}>
      <T v="labelMd" tone="muted">
        {label}
      </T>
      <TextInput
        placeholderTextColor={c.outline}
        accessibilityLabel={label}
        {...props}
        style={[typeStyle('bodyLg'), styles.input, { color: c.onSurface, backgroundColor: c.surfaceContainerLowest, borderColor: c.outlineVariant }, style]}
      />
    </View>
  );
}

export function Empty({ icon, title, body, action }: { icon: IconName; title: string; body?: string; action?: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: c.surfaceContainer }]}>
        <Icon name={icon} size={28} color={c.primary} />
      </View>
      <T v="titleLg" style={{ textAlign: 'center' }}>
        {title}
      </T>
      {body ? (
        <T tone="muted" style={{ textAlign: 'center' }}>
          {body}
        </T>
      ) : null}
      {action}
    </View>
  );
}

export function Notice({ tone = 'info', icon, children }: { tone?: 'info' | 'warning' | 'error'; icon?: IconName; children: ReactNode }) {
  const c = useColors();
  const bg = tone === 'error' ? c.errorContainer : tone === 'warning' ? c.surfaceContainerHigh : c.surfaceContainer;
  const fg = tone === 'error' ? c.onErrorContainer : tone === 'warning' ? c.secondary : c.tertiary;
  return (
    <View style={[styles.notice, { backgroundColor: bg }]}>
      <Icon name={icon ?? (tone === 'info' ? 'info-outline' : 'warning-amber')} size={18} color={fg} />
      <Text style={[typeStyle('bodySm'), { color: tone === 'error' ? c.onErrorContainer : c.onSurface, flex: 1 }]}>{children}</Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  button: {
    minHeight: 50,
    borderRadius: radii.full,
    paddingHorizontal: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  buttonCompact: { minHeight: 34, paddingHorizontal: spacing.lg, borderRadius: radii.full },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    height: 34,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  pill: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radii.full },
  card: { borderRadius: radii.lg, padding: spacing.lg, gap: spacing.sm },
  hero: { borderRadius: radii.xl, padding: spacing.xl, gap: spacing.sm },
  tile: { borderRadius: radii.lg, padding: spacing.lg, gap: 4, minHeight: 104 },
  statRow: { flexDirection: 'row', borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm },
  statCell: { flex: 1, minWidth: 0 },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, minHeight: 52 },
  rowIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  segmented: { flexDirection: 'row', borderRadius: radii.full, padding: 3 },
  segment: { flex: 1, flexDirection: 'row', gap: spacing.xs, alignItems: 'center', justifyContent: 'center', height: 36, borderRadius: radii.full },
  input: { borderWidth: 1, borderRadius: radii.base, paddingHorizontal: spacing.md, paddingVertical: spacing.md, minHeight: 48 },
  empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.section, paddingHorizontal: spacing.xl },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  notice: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderRadius: radii.md, alignItems: 'flex-start' },
});
