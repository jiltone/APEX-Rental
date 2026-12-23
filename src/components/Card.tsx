import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useStyles } from '../theme/ThemeContext';
import { radius, sizes, spacing, type Colors, type Theme } from '../theme/tokens';
import { groupRows } from './ListRow';
import { Text } from './Text';

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles(makeStyles);
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.section}>
      <Text variant="heading" accessibilityRole="header">
        {title}
      </Text>
      {groupRows(children)}
    </View>
  );
}

interface RowProps {
  label: string;
  value: string;
  color?: keyof Colors;
  strong?: boolean;
}

/** Label on the left, value on the right. */
export function Row({ label, value, color = 'text', strong }: RowProps) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.row}>
      <Text variant={strong ? 'bodyStrong' : 'body'} color={strong ? 'text' : 'textMuted'} style={styles.rowLabel}>
        {label}
      </Text>
      <Text variant={strong ? 'heading' : 'bodyStrong'} color={color} style={styles.rowValue}>
        {value}
      </Text>
    </View>
  );
}

export function Divider() {
  const styles = useStyles(makeStyles);
  return <View style={styles.divider} />;
}

const makeStyles = ({ colors, elevation }: Theme) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.lg,
      gap: spacing.md,
      ...elevation,
    },
    section: { gap: spacing.sm },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.lg },
    rowLabel: { flexShrink: 1 },
    rowValue: { flexShrink: 1, textAlign: 'right' },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong },
  });
