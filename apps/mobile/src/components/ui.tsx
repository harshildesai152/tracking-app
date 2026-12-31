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
}: {
  v?: TypeVariant;
  tone?: Tone;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  numberOfLines?: number;
  selectable?: boolean;
}) {
  const c = useColors();
  return (
    <Text style={[typeStyle(v), { color: toneColor(c, tone) }, style]} numberOfLines={numberOfLines} selectable={selectable}>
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

/** Build 104: glass cards. Dark: a faint light layer with a thin edge over the glow. Light: white with a hairline. */
export function useGlass(): ViewStyle {
  const { colors: c, dark } = useApp();
  return dark
    ? { backgroundColor: 'rgba(255,255,255,0.045)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' }
    : { backgroundColor: c.surfaceContainerLowest, borderWidth: StyleSheet.hairlineWidth, borderColor: c.outlineVariant };
}

/** Build 104: content that rises in softly when it first shows. */
export function useEnter(delay = 0) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 280, delay, useNativeDriver: true }).start();
  }, [v, delay]);
  return { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] };
}

export function Card({ children, style, onPress, accessibilityLabel }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accessibilityLabel?: string }) {
  const glass = useGlass();
  const enter = useEnter();
  const base = [styles.card, glass, style];
  if (!onPress) return <Animated.View style={[base, enter]}>{children}</Animated.View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={({ pressed }) => [base, pressed && { opacity: 0.9 }]}>
      {children}
    </Pressable>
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
        <View style={[styles.rowIcon, { backgroundColor: iconColor ?? c.primary }]}>
          <Icon name={icon} size={18} color={iconColor ? '#FFFFFF' : c.onPrimary} />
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
  statRow: { flexDirection: 'row', borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm },
  statCell: { flex: 1, minWidth: 0 },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, minHeight: 52 },
  rowIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  segmented: { flexDirection: 'row', borderRadius: radii.full, padding: 3 },
  segment: { flex: 1, flexDirection: 'row', gap: spacing.xs, alignItems: 'center', justifyContent: 'center', height: 36, borderRadius: radii.full },
  input: { borderWidth: 1, borderRadius: radii.base, paddingHorizontal: spacing.md, paddingVertical: spacing.md, minHeight: 48 },
  empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.section, paddingHorizontal: spacing.xl },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  notice: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderRadius: radii.md, alignItems: 'flex-start' },
});
