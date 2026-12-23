import { useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { sanitizeAmount } from '../lib/money';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { radius, sizes, spacing, typography, type Theme } from '../theme/tokens';
import { Text } from './Text';

interface Props extends Omit<TextInputProps, 'style' | 'onChangeText' | 'value'> {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  error?: string;
  hint?: string;
  prefix?: string;
}

export function Field({ label, error, hint, prefix, multiline, ...input }: Props) {
  const { colors, isDark } = useTheme();
  const styles = useStyles(makeStyles);
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.danger : focused ? colors.accentText : colors.border;

  return (
    <View style={styles.wrap}>
      <Text variant="label" color="textMuted">
        {label}
      </Text>
      <View style={[styles.box, { borderColor }]}>
        {prefix && (
          <Text variant="bodyStrong" color="textFaint">
            {prefix}
          </Text>
        )}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.accentText}
          keyboardAppearance={isDark ? 'dark' : 'light'}
          maxFontSizeMultiplier={1.4}
          multiline={multiline}
          {...input}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.input, multiline && styles.multiline]}
        />
      </View>
      {(error || hint) && (
        <Text variant="caption" color={error ? 'danger' : 'textFaint'} accessibilityLiveRegion="polite">
          {error ?? hint}
        </Text>
      )}
    </View>
  );
}

/** Whole-rupee input. */
export function AmountField({ onChangeText, ...props }: Omit<Props, 'prefix' | 'keyboardType'>) {
  return (
    <Field
      placeholder="0"
      {...props}
      prefix="LKR"
      keyboardType="decimal-pad"
      onChangeText={(text) => onChangeText(sanitizeAmount(text))}
    />
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    wrap: { gap: spacing.sm },
    box: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: sizes.control,
      paddingHorizontal: spacing.lg,
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: sizes.hairline,
    },
    input: {
      flex: 1,
      minWidth: 0,
      minHeight: sizes.control,
      fontFamily: typography.body.fontFamily,
      fontSize: typography.body.fontSize,
      letterSpacing: typography.body.letterSpacing,
      color: colors.text,
      outlineWidth: 0,
    },
    multiline: { minHeight: sizes.textArea, paddingVertical: spacing.md, textAlignVertical: 'top' },
  });
