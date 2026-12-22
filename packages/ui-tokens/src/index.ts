/** Design tokens from design/design-system.md. Shared by the web and mobile apps. */

export const lightColors = {
  // FitMeasure-style palette (build 90): white cards on soft grey, purple accents, lime highlights.
  primary: '#7B4DFF',
  onPrimary: '#FFFFFF',
  primaryContainer: '#DDF97A',
  onPrimaryContainer: '#1A1F05',
  secondary: '#FF7A1A',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#FFE6D3',
  onSecondaryContainer: '#7A3300',
  tertiary: '#2F6BFF',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#E1E9FF',
  onTertiaryContainer: '#0D2F86',
  error: '#E5383B',
  onError: '#FFFFFF',
  errorContainer: '#FFE2E2',
  onErrorContainer: '#9B1114',
  background: '#F3F3F7',
  onBackground: '#121214',
  surface: '#F3F3F7',
  surfaceDim: '#DCDCE3',
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#F8F8FB',
  surfaceContainer: '#ECECF2',
  surfaceContainerHigh: '#E4E4EC',
  surfaceContainerHighest: '#D9D9E2',
  onSurface: '#121214',
  surfaceVariant: '#E8E8EF',
  onSurfaceVariant: '#62626E',
  outline: '#8A8A96',
  outlineVariant: '#DADAE2',
  inverseSurface: '#141416',
  inverseOnSurface: '#F3F3F7',
  inversePrimary: '#C8F25A',
};

export type ColorScheme = typeof lightColors;

export const darkColors: ColorScheme = {
  // Deep charcoal surfaces with electric lime and orange accents.
  primary: '#C8F25A',
  onPrimary: '#121405',
  primaryContainer: '#33410F',
  onPrimaryContainer: '#E2FB9A',
  secondary: '#FF8A3D',
  onSecondary: '#1F0D00',
  secondaryContainer: '#4D2408',
  onSecondaryContainer: '#FFD3B5',
  tertiary: '#9B85FF',
  onTertiary: '#14082F',
  tertiaryContainer: '#2E2366',
  onTertiaryContainer: '#E2DBFF',
  error: '#FF5C5C',
  onError: '#2B0000',
  errorContainer: '#4F1515',
  onErrorContainer: '#FFC4C4',
  background: '#0D0D0F',
  onBackground: '#F5F5F7',
  surface: '#0D0D0F',
  surfaceDim: '#0D0D0F',
  surfaceContainerLowest: '#1A1A1E',
  surfaceContainerLow: '#1A1A1E',
  surfaceContainer: '#24242A',
  surfaceContainerHigh: '#2E2E35',
  surfaceContainerHighest: '#393940',
  onSurface: '#F5F5F7',
  surfaceVariant: '#24242A',
  onSurfaceVariant: '#A3A3AE',
  outline: '#7C7C88',
  outlineVariant: '#2E2E35',
  inverseSurface: '#F3F3F7',
  inverseOnSurface: '#141416',
  inversePrimary: '#7B4DFF',
};

export const brand = { olive: '#4F7B00', lime: '#A3D65C', trailOrange: '#C85A17', alpineBlue: '#1E6B94' } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, section: 32, page: 16 } as const;

export const radii = { sm: 8, base: 12, md: 14, lg: 20, xl: 26, full: 9999 } as const;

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
  // Bold, sporty type scale (build 90): Mona Sans headings, Commissioner text.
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
