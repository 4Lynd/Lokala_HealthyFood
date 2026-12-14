import React, { type ComponentProps } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { theme } from '../../theme';

export type StatusBadgeTone =
  | 'pill'
  | 'accent'
  | 'success'
  | 'warning'
  | 'error'
  | 'neutral';

export type StatusIconName = ComponentProps<typeof Ionicons>['name'];

export interface StatusBadgeProps {
  label: string;
  icon: StatusIconName;
  tone?: StatusBadgeTone;
}

export function StatusBadge({
  label,
  icon,
  tone = 'pill',
}: StatusBadgeProps) {
  const palette = tonePalettes[tone];

  return (
    <View
      accessibilityRole="text"
      style={[
        styles.container,
        {
          backgroundColor: palette.background,
          borderColor: palette.border,
        },
      ]}
    >
      <Ionicons name={icon} size={18} color={palette.foreground} />
      <Text style={[styles.label, { color: palette.foreground }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: theme.spacing.xs,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.radii.pill,
    borderWidth: theme.borders.thin,
  },
  label: {
    fontFamily: theme.fontFamilies.semibold,
    fontSize: theme.typography.fontSizes.caption,
    lineHeight: theme.typography.lineHeights.caption,
  },
});

const tonePalettes: Record<
  StatusBadgeTone,
  { background: string; border: string; foreground: string }
> = {
  pill: {
    background: theme.colors.pill,
    border: theme.colors.slot,
    foreground: theme.colors.pillForeground,
  },
  accent: {
    background: theme.colors.accent,
    border: theme.colors.accent,
    foreground: theme.colors.accentForeground,
  },
  success: {
    background: theme.statusColors.success.background,
    border: theme.statusColors.success.border,
    foreground: theme.statusColors.success.foreground,
  },
  warning: {
    background: theme.statusColors.warning.background,
    border: theme.statusColors.warning.border,
    foreground: theme.statusColors.warning.foreground,
  },
  error: {
    background: theme.statusColors.error.background,
    border: theme.statusColors.error.border,
    foreground: theme.statusColors.error.foreground,
  },
  neutral: {
    background: theme.statusColors.neutral.background,
    border: theme.statusColors.neutral.border,
    foreground: theme.statusColors.neutral.foreground,
  },
};
