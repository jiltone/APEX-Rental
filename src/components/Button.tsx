import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { radius, sizes, spacing, type Theme } from '../theme/tokens';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Pressable';
import { Text } from './Text';

interface Props {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  icon?: IconName;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

const foreground = { primary: 'onAccent', secondary: 'accentText', danger: 'danger' } as const;

export function Button({ label, onPress, variant = 'primary', icon, disabled, style }: Props) {
  const { gradients } = useTheme();
  const styles = useStyles(makeStyles);
  return (
    <Pressable onPress={onPress} disabled={disabled} label={label} style={[styles.base, styles[variant], style]}>
      {variant === 'primary' && (
        <LinearGradient
          colors={gradients.accent}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      <View style={styles.content}>
        {icon && <Icon name={icon} color={foreground[variant]} />}
        <Text variant="bodyStrong" color={foreground[variant]} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

interface IconButtonProps {
  icon: IconName;
  label: string;
  onPress: () => void;
}

export function IconButton({ icon, label, onPress }: IconButtonProps) {
  const styles = useStyles(makeStyles);
  return (
    <Pressable onPress={onPress} label={label} style={styles.iconButton}>
      <Icon name={icon} size="iconLg" color="onAccent" />
    </Pressable>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    base: {
      minHeight: sizes.control,
      borderRadius: radius.md,
      overflow: 'hidden',
      justifyContent: 'center',
      paddingHorizontal: spacing.xl,
    },
    primary: { backgroundColor: colors.accent },
    // Apple's tinted button: a pale wash of the accent behind accent-coloured text.
    secondary: { backgroundColor: colors.accentSoft },
    danger: { backgroundColor: colors.dangerSoft },
    content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
    iconButton: {
      width: sizes.touch,
      height: sizes.touch,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accent,
    },
  });
