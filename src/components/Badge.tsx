import { StyleSheet, View } from 'react-native';
import type { Tone } from '../domain/insights';
import { useTheme } from '../theme/ThemeContext';
import { radius, sizes, spacing, type Colors } from '../theme/tokens';
import { Text } from './Text';

export const toneColor = {
  success: 'success',
  warning: 'warning',
  danger: 'danger',
  neutral: 'neutral',
  accent: 'accentText',
} as const satisfies Record<Tone, keyof Colors>;

const toneFill = {
  success: 'successSoft',
  warning: 'warningSoft',
  danger: 'dangerSoft',
  neutral: 'neutralSoft',
  accent: 'accentSoft',
} as const satisfies Record<Tone, keyof Colors>;

export function Badge({ label, tone }: { label: string; tone: Tone }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: colors[toneFill[tone]] }]}>
      <View style={[styles.dot, { backgroundColor: colors[toneColor[tone]] }]} />
      <Text variant="badge" color={toneColor[tone]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
  },
  dot: { width: sizes.dot, height: sizes.dot, borderRadius: radius.pill },
});
