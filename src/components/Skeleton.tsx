import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { motion, radius, sizes, spacing, type Theme } from '../theme/tokens';

interface Props {
  height: number;
  width?: DimensionValue;
}

export function Skeleton({ height, width = '100%' }: Props) {
  const { gradients } = useTheme();
  const styles = useStyles(makeStyles);
  const [measured, setMeasured] = useState(0);
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.set(withRepeat(withTiming(1, { duration: motion.shimmer, easing: Easing.inOut(Easing.ease) }), -1));
  }, [progress]);

  const sweep = useAnimatedStyle(() => ({ transform: [{ translateX: (progress.value * 2 - 1) * measured }] }));

  return (
    <View style={[styles.block, { height, width }]} onLayout={(e) => setMeasured(e.nativeEvent.layout.width)}>
      <Animated.View style={[StyleSheet.absoluteFill, sweep]}>
        <LinearGradient
          colors={gradients.shimmer}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

const PLACEHOLDERS = [0, 1, 2, 3];

export function ListSkeleton() {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.list} accessible accessibilityLabel="Loading">
      {PLACEHOLDERS.map((i) => (
        <Skeleton key={i} height={sizes.skeletonCard} />
      ))}
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    block: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden' },
    list: { gap: spacing.md },
  });
