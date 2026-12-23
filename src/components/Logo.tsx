import { Image, StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { spacing } from '../theme/tokens';

const light = require('../../assets/logo.png');
const dark = require('../../assets/logo-dark.png');

/** The APEX Rental logo, with white lettering in dark mode. */
export function Logo({ width = 220 }: { width?: number }) {
  const { isDark } = useTheme();
  return (
    <Image
      source={isDark ? dark : light}
      accessibilityRole="image"
      accessibilityLabel="APEX Rental"
      resizeMode="contain"
      style={[styles.logo, { width, height: width * RATIO }]}
    />
  );
}

/** Height over width of the logo image, which is 1214 by 917 pixels. */
const RATIO = 917 / 1214;

const styles = StyleSheet.create({ logo: { alignSelf: 'center', marginTop: spacing.xxl, marginBottom: spacing.lg } });
