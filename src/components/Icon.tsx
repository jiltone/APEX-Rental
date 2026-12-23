import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';
import { useTheme } from '../theme/ThemeContext';
import { sizes, type Colors } from '../theme/tokens';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

interface Props {
  name: IconName;
  size?: 'iconSm' | 'iconMd' | 'iconLg' | 'iconXl';
  color?: keyof Colors;
}

export function Icon({ name, size = 'iconMd', color = 'text' }: Props) {
  const { colors } = useTheme();
  return <MaterialCommunityIcons name={name} size={sizes[size]} color={colors[color]} />;
}
