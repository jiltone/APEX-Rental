import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/** Single source of truth for the visual language. Screens never hardcode these values. */
/**
 * Apple-style palettes, after iOS system colours: grouped grey backgrounds, white or graphite cells, system blue.
 * Greys and status colours are a shade deeper than Apple's where needed for 4.5:1 text contrast.
 */
const dark = {
  bg: '#000000',
  surface: '#1C1C1E',
  surfaceRaised: '#2C2C2E',
  border: '#38383A',
  borderStrong: '#48484A',

  text: '#FFFFFF',
  textMuted: '#AEAEB2',
  textFaint: '#98989D',

  accent: '#0071E3',
  accentDeep: '#0071E3',
  accentText: '#4DA3FF',
  accentSoft: 'rgba(10, 132, 255, 0.20)',
  onAccent: '#FFFFFF',
  onAccentMuted: 'rgba(255, 255, 255, 0.85)',

  success: '#30D158',
  successSoft: 'rgba(48, 209, 88, 0.16)',
  warning: '#FF9F0A',
  warningSoft: 'rgba(255, 159, 10, 0.16)',
  danger: '#FF6961',
  dangerSoft: 'rgba(255, 69, 58, 0.18)',
  neutral: '#AEAEB2',
  neutralSoft: 'rgba(142, 142, 147, 0.20)',

  /** Chart series, checked for colour-blind separation on `surface`. */
  chartA: '#0A84FF',
  chartB: '#D98000',
  paper: '#FFFFFF',
  ink: '#1A2233',

  scrim: 'rgba(0, 0, 0, 0.6)',
  shimmer: 'rgba(255, 255, 255, 0.08)',
  shimmerEdge: 'rgba(255, 255, 255, 0)',
  tabBar: Platform.select({ android: '#161618', default: 'rgba(22, 22, 24, 0.82)' }),
} as const;

export type Colors = { [K in keyof typeof dark]: string };

const light: Colors = {
  bg: '#F2F2F7',
  surface: '#FFFFFF',
  surfaceRaised: '#EBEBF0',
  border: '#D8D8DC',
  borderStrong: '#C7C7CC',

  text: '#000000',
  textMuted: '#636366',
  textFaint: '#636366',

  accent: '#0071E3',
  accentDeep: '#0071E3',
  accentText: '#005BB8',
  accentSoft: 'rgba(0, 113, 227, 0.09)',
  onAccent: '#FFFFFF',
  onAccentMuted: 'rgba(255, 255, 255, 0.85)',

  success: '#1A7331',
  successSoft: 'rgba(52, 199, 89, 0.12)',
  warning: '#A34A00',
  warningSoft: 'rgba(255, 149, 0, 0.16)',
  danger: '#C4000F',
  dangerSoft: 'rgba(255, 59, 48, 0.10)',
  neutral: '#5A5A5F',
  neutralSoft: 'rgba(120, 120, 128, 0.12)',

  chartA: '#0071E3',
  chartB: '#C25E00',
  paper: '#FFFFFF',
  ink: '#1A2233',

  scrim: 'rgba(0, 0, 0, 0.4)',
  shimmer: 'rgba(0, 0, 0, 0.05)',
  shimmerEdge: 'rgba(0, 0, 0, 0)',
  tabBar: Platform.select({ android: '#F9F9F9', default: 'rgba(249, 249, 249, 0.82)' }),
};

export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, xxxl: 40 } as const;

export const radius = { sm: 10, md: 12, lg: 14, pill: 999 } as const;

/** The phone's own typeface: San Francisco on iPhone, Roboto on Android. */
const family = Platform.select({
  web: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", sans-serif',
  ios: 'System',
  default: undefined,
});

export const fonts = { family } as const;

/** iOS text styles: large title, title 2, title 3, body, subheadline, footnote, caption. */
export const typography = {
  display: { fontFamily: family, fontWeight: '700', fontSize: 34, lineHeight: 41, letterSpacing: 0.4 },
  title: { fontFamily: family, fontWeight: '700', fontSize: 22, lineHeight: 28, letterSpacing: -0.3 },
  heading: { fontFamily: family, fontWeight: '600', fontSize: 20, lineHeight: 25, letterSpacing: -0.4 },
  bodyStrong: { fontFamily: family, fontWeight: '600', fontSize: 17, lineHeight: 22, letterSpacing: -0.4 },
  body: { fontFamily: family, fontWeight: '400', fontSize: 17, lineHeight: 22, letterSpacing: -0.4 },
  label: { fontFamily: family, fontWeight: '400', fontSize: 13, lineHeight: 18, letterSpacing: -0.1 },
  caption: { fontFamily: family, fontWeight: '400', fontSize: 13, lineHeight: 18, letterSpacing: -0.1 },
  badge: { fontFamily: family, fontWeight: '600', fontSize: 12, lineHeight: 16 },
  tab: { fontFamily: family, fontWeight: '500', fontSize: 10, letterSpacing: 0.1 },
} as const satisfies Record<string, TextStyle>;

export const sizes = {
  touch: 44,
  control: 50,
  hairline: 1,
  stripe: 5,
  notch: 16,
  dot: 6,
  iconSm: 16,
  iconMd: 20,
  iconLg: 24,
  iconXl: 32,
  iconTile: 30,
  avatar: 48,
  emptyIcon: 72,
  statCard: 148,
  tabBar: 60,
  sheetHandle: 40,
  sheetMaxWidth: 560,
  contentMaxWidth: 640,
  narrow: 350,
  textArea: 92,
  chart: 180,
  signature: 140,
  thumbnail: 88,
  reportText: 150,
  reportNumber: 112,
  skeletonLine: 14,
  skeletonCard: 108,
  skeletonStat: 124,
} as const;

export const motion = {
  duration: 320,
  fast: 160,
  stagger: 45,
  maxStagger: 8,
  shimmer: 1200,
  pressScale: 0.98,
  enterScale: 0.97,
  enterOffset: 10,
  spring: { damping: 18, stiffness: 320, mass: 0.6 },
} as const;

export const opacity = { disabled: 0.45, pressed: 0.7 } as const;

const theme = (colors: Colors, isDark: boolean) => ({
  colors,
  isDark,
  gradients: {
    accent: [colors.accent, colors.accentDeep],
    shimmer: [colors.shimmerEdge, colors.shimmer, colors.shimmerEdge],
  } as const,
  /** Apple's grouped style is flat: cells sit on the grey background without shadows. */
  elevation: {
    shadowColor: '#000000',
    shadowOpacity: isDark ? 0 : 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 0,
  } satisfies ViewStyle,
});

export type Theme = ReturnType<typeof theme>;
export const themes = { dark: theme(dark, true), light: theme(light, false) };
