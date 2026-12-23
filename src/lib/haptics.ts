import * as Haptics from 'expo-haptics';

// Haptics are decorative: devices without a motor must never surface an error.
const quietly = (run: () => Promise<void>) => {
  run().catch(() => {});
};

export const haptics = {
  select: () => quietly(() => Haptics.selectionAsync()),
  success: () => quietly(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  error: () => quietly(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};
