import { Text as RNText, type TextProps } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { typography, type Colors } from '../theme/tokens';

interface Props extends TextProps {
  variant?: keyof typeof typography;
  color?: keyof Colors;
}

export function Text({ variant = 'body', color = 'text', style, ...rest }: Props) {
  const { colors } = useTheme();
  return <RNText maxFontSizeMultiplier={1.4} {...rest} style={[typography[variant], { color: colors[color] }, style]} />;
}
