/** Design tokens from design/design-system.md. Shared by the web and mobile apps. */

export const lightColors = {
  // "Green" light: soft mint page, white cards, one green for the main action, deep green-black text.
  primary: '#16A34A',
  onPrimary: '#FFFFFF',
  primaryContainer: '#4ADE80',
  onPrimaryContainer: '#04140A',
  secondary: '#0F7A3A',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#D4F5DE',
  onSecondaryContainer: '#06301A',
  tertiary: '#0E9F6E',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#BBF7D0',
  onTertiaryContainer: '#06301A',
  error: '#E5484D',
  onError: '#FFFFFF',
  errorContainer: '#FFE1E1',
  onErrorContainer: '#7A1616',
  background: '#EEF5F0',
  onBackground: '#0A1A10',
  surface: '#EEF5F0',
  surfaceDim: '#DDE9E1',
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#F7FBF8',
  surfaceContainer: '#E4EFE8',
  surfaceContainerHigh: '#DAE8DF',
  surfaceContainerHighest: '#CFE0D5',
  onSurface: '#0A1A10',
  surfaceVariant: '#E4EFE8',
  onSurfaceVariant: '#5D7466',
  outline: '#93A89B',
  outlineVariant: '#DCE8E0',
  inverseSurface: '#0A1A10',
  inverseOnSurface: '#FFFFFF',
  inversePrimary: '#4ADE80',
};

export type ColorScheme = typeof lightColors;

export const darkColors: ColorScheme = {
  // "Green" dark: green-black page with a soft green glow, one bright green kept for the main action.
  primary: '#4ADE80',
  onPrimary: '#04140A',
  primaryContainer: '#4ADE80',
  onPrimaryContainer: '#04140A',
  secondary: '#86EFAC',
  onSecondary: '#04140A',
  secondaryContainer: '#DDF7E6',
  onSecondaryContainer: '#06301A',
  tertiary: '#5EEAD4',
  onTertiary: '#04201C',
  tertiaryContainer: '#BBF7D0',
  onTertiaryContainer: '#06301A',
  error: '#FF6B6B',
  onError: '#2B0000',
  errorContainer: '#4A1F22',
  onErrorContainer: '#FFC9C9',
  background: '#06110A',
  onBackground: '#F1FBF4',
  surface: '#06110A',
  surfaceDim: '#040C07',
  surfaceContainerLowest: '#0F1F15',
  surfaceContainerLow: '#12251A',
  surfaceContainer: '#16291E',
  surfaceContainerHigh: '#1C3325',
  surfaceContainerHighest: '#233D2C',
  onSurface: '#F1FBF4',
  surfaceVariant: '#16291E',
  onSurfaceVariant: '#8DA897',
  outline: '#4E6B58',
  outlineVariant: '#1D3426',
  inverseSurface: '#F1FBF4',
  inverseOnSurface: '#06110A',
  inversePrimary: '#16A34A',
};

export const brand = { olive: '#4F7B00', lime: '#A3D65C', trailOrange: '#C85A17', alpineBlue: '#1E6B94' } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, section: 32, page: 16 } as const;

// Build 104: 8-point steps for the larger shapes.
export const radii = { sm: 8, base: 12, md: 18, lg: 26, xl: 32, full: 9999 } as const;

export const motion = { stateChange: 120, surfaceEnter: 280, surfaceExit: 160, stagger: 40 } as const;

export const fontFamilies = {
  headline: 'MonaSans',
  body: 'Commissioner',
  mono: 'SourceCodePro',
} as const;

export interface TypeStyle {
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  fontWeight: '400' | '500' | '600' | '700' | '800';
  family: keyof typeof fontFamilies;
}

export const typography = {
  // Build 104: a short type scale (34 for hero numbers, 22 for titles, 17, 15 and 12) so the page reads by size.
  displayLg: { fontSize: 40, lineHeight: 46, letterSpacing: -1.2, fontWeight: '700', family: 'headline' },
  headlineLg: { fontSize: 22, lineHeight: 28, letterSpacing: -0.4, fontWeight: '700', family: 'headline' },
  headlineMd: { fontSize: 22, lineHeight: 28, letterSpacing: -0.4, fontWeight: '700', family: 'headline' },
  headlineSm: { fontSize: 17, lineHeight: 22, letterSpacing: -0.2, fontWeight: '600', family: 'headline' },
  titleLg: { fontSize: 17, lineHeight: 22, letterSpacing: -0.2, fontWeight: '600', family: 'body' },
  titleMd: { fontSize: 15, lineHeight: 20, letterSpacing: -0.1, fontWeight: '600', family: 'body' },
  bodyLg: { fontSize: 15, lineHeight: 22, letterSpacing: 0, fontWeight: '400', family: 'body' },
  bodyMd: { fontSize: 15, lineHeight: 21, letterSpacing: 0, fontWeight: '400', family: 'body' },
  bodySm: { fontSize: 12, lineHeight: 16, letterSpacing: 0.1, fontWeight: '400', family: 'body' },
  labelLg: { fontSize: 15, lineHeight: 20, letterSpacing: 0, fontWeight: '600', family: 'body' },
  labelMd: { fontSize: 12, lineHeight: 16, letterSpacing: 0.2, fontWeight: '600', family: 'body' },
  labelSm: { fontSize: 12, lineHeight: 14, letterSpacing: 0.3, fontWeight: '600', family: 'body' },
  monoMd: { fontSize: 15, lineHeight: 20, letterSpacing: 0, fontWeight: '600', family: 'mono' },
  monoSm: { fontSize: 12, lineHeight: 16, letterSpacing: 0, fontWeight: '500', family: 'mono' },
} as const satisfies Record<string, TypeStyle>;

export type TypeVariant = keyof typeof typography;
