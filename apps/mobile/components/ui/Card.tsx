import React, { type ReactNode } from 'react';
import { StyleSheet, Text, View, type ViewProps } from 'react-native';
import { theme } from '../../theme';

export function Card({ style, children, ...props }: ViewProps) {
  return (
    <View style={[styles.card, style]} {...props}>
      {children}
    </View>
  );
}

export function CardHeader({ style, children, ...props }: ViewProps) {
  return (
    <View style={[styles.header, style]} {...props}>
      {children}
    </View>
  );
}

export function CardTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function CardDescription({ children }: { children: ReactNode }) {
  return <Text style={styles.description}>{children}</Text>;
}

export function CardContent({ style, children, ...props }: ViewProps) {
  return (
    <View style={[styles.content, style]} {...props}>
      {children}
    </View>
  );
}

export function CardFooter({ style, children, ...props }: ViewProps) {
  return (
    <View style={[styles.footer, style]} {...props}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.radii.card,
    borderWidth: theme.borders.thin,
    borderColor: theme.colors.border,
    padding: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  header: {
    gap: theme.spacing.xs,
  },
  title: {
    fontFamily: theme.fontFamilies.heading,
    fontSize: theme.typography.fontSizes.cardTitle,
    lineHeight: theme.typography.lineHeights.cardTitle,
    color: theme.colors.cardForeground,
  },
  description: {
    fontFamily: theme.fontFamilies.regular,
    fontSize: theme.typography.fontSizes.body,
    lineHeight: theme.typography.lineHeights.body,
    color: theme.colors.mutedForeground,
  },
  content: {
    gap: theme.spacing.md,
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingTop: theme.spacing.xs,
  },
});
