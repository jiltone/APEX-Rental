import type { ReactNode } from 'react';
import { Pressable as RNPressable, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { motion, opacity } from '../theme/tokens';

const AnimatedPressable = Animated.createAnimatedComponent(RNPressable);

interface Props {
  children: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  label?: string;
  role?: 'button' | 'radio';
  checked?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Touchable with press-scale feedback. Base for every button, chip and tappable card. */
export function Pressable({ children, onPress, disabled, label, role = 'button', checked, style }: Props) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <AnimatedPressable
      accessibilityRole={role}
      accessibilityLabel={label}
      aria-checked={checked}
      aria-disabled={!!disabled}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => scale.set(withSpring(motion.pressScale, motion.spring))}
      onPressOut={() => scale.set(withSpring(1, motion.spring))}
      style={[style, disabled && { opacity: opacity.disabled }, animated]}>
      {children}
    </AnimatedPressable>
  );
}
