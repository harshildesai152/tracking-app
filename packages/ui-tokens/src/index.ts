/** Design tokens from design/design-system.md. Shared by the web and mobile apps. */

export const lightColors = {
  primary: '#3D6000',
  onPrimary: '#FFFFFF',
  primaryContainer: '#4F7B00',
  onPrimaryContainer: '#DCFFAA',
  secondary: '#A04100',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#FF8340',
  onSecondaryContainer: '#682800',
  tertiary: '#005C84',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#2C759F',
  onTertiaryContainer: '#E9F4FF',
  error: '#BA1A1A',
  onError: '#FFFFFF',
  errorContainer: '#FFDAD5',
  onErrorContainer: '#930009',
  background: '#F7FBEF',
  onBackground: '#181D16',
  surface: '#F7FBEF',
  surfaceDim: '#D7DCD0',
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#F1F5E9',
  surfaceContainer: '#EBEFE4',
  surfaceContainerHigh: '#E5EADE',
  surfaceContainerHighest: '#E0E4D9',
  onSurface: '#181D16',
  surfaceVariant: '#DFE5CF',
  onSurfaceVariant: '#434939',
  outline: '#737967',
  outlineVariant: '#C3C9B4',
  inverseSurface: '#2D322A',
  inverseOnSurface: '#EEF2E7',
  inversePrimary: '#A3D65C',
};

export type ColorScheme = typeof lightColors;

export const darkColors: ColorScheme = {
  primary: '#A3D65C',
  onPrimary: '#203600',
  primaryContainer: '#4F7B00',
  onPrimaryContainer: '#DCFFAA',
  secondary: '#FFB693',
  onSecondary: '#562000',
  secondaryContainer: '#AF4800',
  onSecondaryContainer: '#FFE2D6',
  tertiary: '#8CCEFC',
  onTertiary: '#00344D',
  tertiaryContainer: '#2C759F',
  onTertiaryContainer: '#E9F4FF',
  error: '#FFB4AB',
  onError: '#690004',
  errorContainer: '#930009',
  onErrorContainer: '#FFDAD5',
  background: '#10150E',
  onBackground: '#E0E4D9',
  surface: '#10150E',
  surfaceDim: '#10150E',
  surfaceContainerLowest: '#0B0F09',
  surfaceContainerLow: '#181D16',
  surfaceContainer: '#1C211A',
  surfaceContainerHigh: '#262B24',
  surfaceContainerHighest: '#31362E',
  onSurface: '#E0E4D9',
  surfaceVariant: '#434939',
  onSurfaceVariant: '#C3C9B4',
  outline: '#8D9380',
  outlineVariant: '#434939',
  inverseSurface: '#E0E4D9',
  inverseOnSurface: '#2D322A',
  inversePrimary: '#436900',
};

export const brand = { olive: '#4F7B00', lime: '#A3D65C', trailOrange: '#C85A17', alpineBlue: '#1E6B94' } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, section: 32, page: 16 } as const;

export const radii = { sm: 6, base: 8, md: 12, lg: 16, xl: 24, full: 9999 } as const;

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
  displayLg: { fontSize: 30, lineHeight: 34, letterSpacing: -0.5, fontWeight: '800', family: 'headline' },
  headlineLg: { fontSize: 28, lineHeight: 34, letterSpacing: -0.4, fontWeight: '700', family: 'headline' },
  headlineMd: { fontSize: 22, lineHeight: 28, letterSpacing: -0.25, fontWeight: '700', family: 'headline' },
  headlineSm: { fontSize: 18, lineHeight: 24, letterSpacing: -0.15, fontWeight: '700', family: 'headline' },
  titleLg: { fontSize: 17, lineHeight: 22, letterSpacing: 0, fontWeight: '600', family: 'body' },
  titleMd: { fontSize: 15, lineHeight: 20, letterSpacing: 0, fontWeight: '600', family: 'body' },
  bodyLg: { fontSize: 16, lineHeight: 24, letterSpacing: 0, fontWeight: '400', family: 'body' },
  bodyMd: { fontSize: 14, lineHeight: 20, letterSpacing: 0, fontWeight: '400', family: 'body' },
  bodySm: { fontSize: 12, lineHeight: 16, letterSpacing: 0.1, fontWeight: '400', family: 'body' },
  labelLg: { fontSize: 14, lineHeight: 18, letterSpacing: 0.1, fontWeight: '600', family: 'body' },
  labelMd: { fontSize: 12, lineHeight: 16, letterSpacing: 0.2, fontWeight: '600', family: 'body' },
  labelSm: { fontSize: 11, lineHeight: 14, letterSpacing: 0.3, fontWeight: '600', family: 'body' },
  monoMd: { fontSize: 14, lineHeight: 18, letterSpacing: 0, fontWeight: '600', family: 'mono' },
  monoSm: { fontSize: 12, lineHeight: 16, letterSpacing: 0, fontWeight: '500', family: 'mono' },
} as const satisfies Record<string, TypeStyle>;

export type TypeVariant = keyof typeof typography;
