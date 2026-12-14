import React from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { theme } from '../../theme';

export interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string | null;
}

export function TextField({
  label,
  error,
  style,
  ...props
}: TextFieldProps) {
  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={theme.colors.mutedForeground}
        style={[styles.input, error ? styles.inputError : null, style]}
        {...props}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.errorText}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: theme.spacing.xs,
  },
  label: {
    fontFamily: theme.fontFamilies.semibold,
    fontSize: theme.typography.fontSizes.body,
    lineHeight: theme.typography.lineHeights.body,
    color: theme.colors.foreground,
  },
  input: {
    minHeight: theme.accessibility.minTouchTargetDp,
    borderRadius: theme.radii.input,
    borderWidth: theme.borders.thin,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.background,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    fontFamily: theme.fontFamilies.regular,
    fontSize: theme.typography.fontSizes.body,
    lineHeight: theme.typography.lineHeights.body,
    color: theme.colors.foreground,
  },
  inputError: {
    borderColor: theme.statusColors.error.solid,
  },
  errorText: {
    fontFamily: theme.fontFamilies.medium,
    fontSize: theme.typography.fontSizes.caption,
    lineHeight: theme.typography.lineHeights.caption,
    color: theme.statusColors.error.foreground,
  },
});
