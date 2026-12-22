/** Design tokens from design/design-system.md. Shared by the web and mobile apps. */

export const lightColors = {
  // Apple-style palette (build 88): iOS system colours, grouped grey background and white cards.
  primary: '#007AFF',
  onPrimary: '#FFFFFF',
  primaryContainer: '#DCEBFF',
  onPrimaryContainer: '#0040A8',
  secondary: '#FF9500',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#FFEBD1',
  onSecondaryContainer: '#8A4B00',
  tertiary: '#5856D6',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#E6E5FA',
  onTertiaryContainer: '#2E2C8F',
  error: '#FF3B30',
  onError: '#FFFFFF',
  errorContainer: '#FFE3E1',
  onErrorContainer: '#B3170E',
  background: '#F2F2F7',
  onBackground: '#000000',
  surface: '#F2F2F7',
  surfaceDim: '#D1D1D6',
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#F7F7FA',
  surfaceContainer: '#E9E9EE',
  surfaceContainerHigh: '#E1E1E6',
  surfaceContainerHighest: '#D1D1D6',
  onSurface: '#000000',
  surfaceVariant: '#E5E5EA',
  onSurfaceVariant: '#6C6C70',
  outline: '#8E8E93',
  outlineVariant: '#C6C6C8',
  inverseSurface: '#1C1C1E',
  inverseOnSurface: '#F2F2F7',
  inversePrimary: '#0A84FF',
};

export type ColorScheme = typeof lightColors;

export const darkColors: ColorScheme = {
  primary: '#0A84FF',
  onPrimary: '#FFFFFF',
  primaryContainer: '#0B2F5C',
  onPrimaryContainer: '#A8CFFF',
  secondary: '#FF9F0A',
  onSecondary: '#000000',
  secondaryContainer: '#4A2D00',
  onSecondaryContainer: '#FFD69E',
  tertiary: '#7D7AFF',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#2A2966',
  onTertiaryContainer: '#D9D8FF',
  error: '#FF453A',
  onError: '#FFFFFF',
  errorContainer: '#4D1612',
  onErrorContainer: '#FFB8B2',
  background: '#000000',
  onBackground: '#FFFFFF',
  surface: '#000000',
  surfaceDim: '#000000',
  surfaceContainerLowest: '#1C1C1E',
  surfaceContainerLow: '#1C1C1E',
  surfaceContainer: '#2C2C2E',
  surfaceContainerHigh: '#3A3A3C',
  surfaceContainerHighest: '#48484A',
  onSurface: '#FFFFFF',
  surfaceVariant: '#2C2C2E',
  onSurfaceVariant: '#AEAEB2',
  outline: '#8E8E93',
  outlineVariant: '#38383A',
  inverseSurface: '#F2F2F7',
  inverseOnSurface: '#1C1C1E',
  inversePrimary: '#007AFF',
};

export const brand = { olive: '#4F7B00', lime: '#A3D65C', trailOrange: '#C85A17', alpineBlue: '#1E6B94' } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, section: 32, page: 16 } as const;

export const radii = { sm: 6, base: 10, md: 12, lg: 14, xl: 22, full: 9999 } as const;

export const motion = { stateChange: 100, surfaceEnter: 240, surfaceExit: 150 } as const;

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
  // Apple-style type scale (build 88), drawn in the phone's own system font.
  displayLg: { fontSize: 32, lineHeight: 38, letterSpacing: -0.4, fontWeight: '700', family: 'headline' },
  headlineLg: { fontSize: 28, lineHeight: 34, letterSpacing: -0.4, fontWeight: '700', family: 'headline' },
  headlineMd: { fontSize: 22, lineHeight: 28, letterSpacing: -0.3, fontWeight: '700', family: 'headline' },
  headlineSm: { fontSize: 19, lineHeight: 24, letterSpacing: -0.2, fontWeight: '600', family: 'headline' },
  titleLg: { fontSize: 17, lineHeight: 22, letterSpacing: -0.2, fontWeight: '600', family: 'body' },
  titleMd: { fontSize: 15, lineHeight: 20, letterSpacing: -0.1, fontWeight: '600', family: 'body' },
  bodyLg: { fontSize: 16, lineHeight: 22, letterSpacing: -0.1, fontWeight: '400', family: 'body' },
  bodyMd: { fontSize: 14, lineHeight: 20, letterSpacing: 0, fontWeight: '400', family: 'body' },
  bodySm: { fontSize: 12, lineHeight: 16, letterSpacing: 0, fontWeight: '400', family: 'body' },
  labelLg: { fontSize: 14, lineHeight: 18, letterSpacing: 0, fontWeight: '600', family: 'body' },
  labelMd: { fontSize: 12, lineHeight: 16, letterSpacing: 0, fontWeight: '600', family: 'body' },
  labelSm: { fontSize: 11, lineHeight: 13, letterSpacing: 0.1, fontWeight: '600', family: 'body' },
  monoMd: { fontSize: 14, lineHeight: 18, letterSpacing: 0, fontWeight: '600', family: 'mono' },
  monoSm: { fontSize: 12, lineHeight: 16, letterSpacing: 0, fontWeight: '500', family: 'mono' },
} as const satisfies Record<string, TypeStyle>;

export type TypeVariant = keyof typeof typography;
