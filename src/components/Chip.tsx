import { StyleSheet, View } from 'react-native';
import { haptics } from '../lib/haptics';
import { useStyles } from '../theme/ThemeContext';
import { radius, sizes, spacing, type Theme } from '../theme/tokens';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Pressable';
import { Text } from './Text';

interface Props {
  label: string;
  detail?: string;
  icon?: IconName;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}

export function Chip({ label, detail, icon, selected, disabled, onPress }: Props) {
  const styles = useStyles(makeStyles);
  return (
    <Pressable
      role="radio"
      label={detail ? `${label}, ${detail}` : label}
      checked={selected}
      disabled={disabled}
      onPress={() => {
        haptics.select();
        onPress();
      }}
      style={[styles.chip, selected && styles.selected]}>
      {icon && <Icon name={icon} color={selected ? 'onAccent' : 'textMuted'} />}
      <View style={styles.text}>
        <Text variant="bodyStrong" color={selected ? 'onAccent' : 'text'} numberOfLines={1}>
          {label}
        </Text>
        {detail && (
          <Text variant="caption" color={selected ? 'onAccentMuted' : 'textMuted'} numberOfLines={1}>
            {detail}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: sizes.touch,
      maxWidth: '100%',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      borderRadius: radius.pill,
      borderWidth: sizes.hairline,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    selected: { backgroundColor: colors.accent, borderColor: colors.accent },
    text: { flexShrink: 1 },
  });
