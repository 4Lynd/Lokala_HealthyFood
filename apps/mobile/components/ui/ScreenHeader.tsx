import React, { type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { theme } from '../../theme';

export interface ScreenHeaderProps {
  title: string;
  description?: string;
  rightAction?: ReactNode;
}

export function ScreenHeader({
  title,
  description,
  rightAction,
}: ScreenHeaderProps) {
  return (
    <View style={styles.container}>
      <View style={styles.textColumn}>
        <Text style={styles.title}>{title}</Text>
        {description ? (
          <Text style={styles.description}>{description}</Text>
        ) : null}
      </View>
      {rightAction ? <View style={styles.action}>{rightAction}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.lg,
    backgroundColor: theme.colors.background,
    borderBottomWidth: theme.borders.thin,
    borderBottomColor: theme.colors.border,
  },
  textColumn: {
    flex: 1,
    gap: theme.spacing.xs,
  },
  title: {
    fontFamily: theme.fontFamilies.heading,
    fontSize: theme.typography.fontSizes.headerTitle,
    lineHeight: theme.typography.lineHeights.headerTitle,
    color: theme.colors.primary,
  },
  description: {
    fontFamily: theme.fontFamilies.regular,
    fontSize: theme.typography.fontSizes.body,
    lineHeight: theme.typography.lineHeights.body,
    color: theme.colors.mutedForeground,
  },
  action: {
    flexShrink: 0,
  },
});
