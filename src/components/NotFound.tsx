import { useNavigation } from '@react-navigation/native';
import { EmptyState } from './EmptyState';
import { Screen } from './Screen';

/** Shown when a link points to a record that is not on this device. */
export function NotFound() {
  const navigation = useNavigation();
  return (
    <Screen>
      <EmptyState
        icon="file-question-outline"
        title="Record not found"
        message="It may not have synced to this phone yet."
        action={{ label: 'Go back', onPress: () => navigation.goBack() }}
      />
    </Screen>
  );
}
