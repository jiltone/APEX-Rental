import { StyleSheet, View } from 'react-native';
import { spacing } from '../theme/tokens';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

interface Props {
  icon: IconName;
  text: string;
  action: string;
  actionIcon?: IconName;
  onPress: () => void;
}

/** Something that must be added before the form can go ahead, with the button that fixes it. */
export function Needed({ icon, text, action, actionIcon = 'camera-outline', onPress }: Props) {
  return (
    <>
      <View style={styles.row}>
        <Icon name={icon} color="warning" />
        <Text color="warning" style={styles.text}>
          {text}
        </Text>
      </View>
      <Button label={action} icon={actionIcon} onPress={onPress} />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  text: { flex: 1 },
});
