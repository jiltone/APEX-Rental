import { StyleSheet, View } from 'react-native';
import { useStyles } from '../theme/ThemeContext';
import { radius, sizes, spacing, type Theme } from '../theme/tokens';
import { Appear } from './Appear';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

interface Props {
  icon: IconName;
  title: string;
  message: string;
  action?: { label: string; onPress: () => void };
}

export function EmptyState({ icon, title, message, action }: Props) {
  const styles = useStyles(makeStyles);
  return (
    <Appear style={styles.wrap}>
      <View style={styles.icon}>
        <Icon name={icon} size="iconXl" color="accentText" />
      </View>
      <Text variant="heading" style={styles.center}>
        {title}
      </Text>
      <Text color="textMuted" style={styles.center}>
        {message}
      </Text>
      {action && <Button label={action.label} onPress={action.onPress} style={styles.action} />}
    </Appear>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    wrap: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg },
    icon: {
      width: sizes.emptyIcon,
      height: sizes.emptyIcon,
      borderRadius: radius.lg,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accentSoft,
      marginBottom: spacing.sm,
    },
    center: { textAlign: 'center' },
    action: { marginTop: spacing.md },
  });
