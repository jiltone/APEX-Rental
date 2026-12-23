import { useEffect, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { motion } from '../theme/tokens';

interface Props {
  children: ReactNode;
  /** Position in a list, used to stagger the entrance. */
  index?: number;
  style?: StyleProp<ViewStyle>;
}

/** Fades, lifts and scales its children in on mount. */
export function Appear({ children, index = 0, style }: Props) {
  const progress = useSharedValue(0);

  useEffect(() => {
    const delay = Math.min(index, motion.maxStagger) * motion.stagger;
    progress.set(withDelay(delay, withTiming(1, { duration: motion.duration, easing: Easing.out(Easing.cubic) })));
    // Plays once on mount. A later index change must not replay it.
  }, []);

  const animated = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: (1 - progress.value) * motion.enterOffset },
      { scale: motion.enterScale + progress.value * (1 - motion.enterScale) },
    ],
  }));

  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}
