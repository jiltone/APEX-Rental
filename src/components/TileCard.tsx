import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStyles } from '../theme/ThemeContext';
import { radius, sizes, spacing, type Theme } from '../theme/tokens';
import { Icon } from './Icon';
import { Pressable } from './Pressable';
import { Text } from './Text';

interface HeaderProps {
  leading?: ReactNode;
  title: string;
  subtitle: string;
  trailing?: ReactNode;
}

/** Icon or initials tile beside a title and subtitle. */
export function TileHeader({ leading, title, subtitle, trailing }: HeaderProps) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.header}>
      {leading && <View style={styles.tile}>{leading}</View>}
      <View style={styles.text}>
        <Text variant="heading" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="caption" color="textMuted" numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {trailing}
    </View>
  );
}

interface Props extends HeaderProps {
  label: string;
  onPress: () => void;
  children?: ReactNode;
}

/** Tappable list card. */
export function TileCard({ label, onPress, children, trailing, ...header }: Props) {
  const styles = useStyles(makeStyles);
  return (
    <Pressable onPress={onPress} label={label} style={styles.card}>
      <TileHeader {...header} trailing={trailing ?? <Icon name="chevron-right" size="iconLg" color="textFaint" />} />
      {children}
    </Pressable>
  );
}

const makeStyles = ({ colors, elevation }: Theme) =>
  StyleSheet.create({
    card: {
      padding: spacing.lg,
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      ...elevation,
    },
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    tile: {
      width: sizes.avatar,
      height: sizes.avatar,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accentSoft,
    },
    text: { flex: 1 },
  });
