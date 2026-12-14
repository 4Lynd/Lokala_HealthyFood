import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AuthLoginSchema, type AuthLoginInput } from '@lokala/shared';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ScreenHeader,
  StatusBadge,
  TextField,
} from '../../components/ui';
import { useAuth } from '../../lib/auth-context';
import { theme } from '../../theme';

export default function CourierLoginScreen() {
  const { login } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AuthLoginInput>({
    resolver: zodResolver(AuthLoginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: AuthLoginInput) => {
    setServerError(null);
    const res = await login(values);
    if (!res.ok) {
      setServerError(res.message);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScreenHeader
        title="Lokala Kurir"
        description="Masuk dengan akun kurir untuk memulai pengantaran"
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'android' ? 'height' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <Card>
            <CardHeader>
              <StatusBadge
                label="Khusus Peran Kurir"
                icon="bicycle-outline"
                tone="pill"
              />
              <CardTitle>Masuk Akun Kurir</CardTitle>
              <CardDescription>
                Gunakan email dan password akun COURIER yang terdaftar.
              </CardDescription>
            </CardHeader>

            <CardContent>
              {serverError ? (
                <View accessibilityRole="alert" style={styles.errorBanner}>
                  <Text style={styles.errorBannerText}>{serverError}</Text>
                </View>
              ) : null}

              <Controller
                control={control}
                name="email"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextField
                    label="Email"
                    placeholder="kurir@lokala.id"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    value={value}
                    onBlur={onBlur}
                    onChangeText={onChange}
                    error={errors.email?.message}
                  />
                )}
              />

              <Controller
                control={control}
                name="password"
                render={({ field: { onChange, onBlur, value } }) => (
                  <TextField
                    label="Password"
                    placeholder="Masukkan password"
                    secureTextEntry
                    autoCapitalize="none"
                    value={value}
                    onBlur={onBlur}
                    onChangeText={onChange}
                    error={errors.password?.message}
                  />
                )}
              />
            </CardContent>
          </Card>

          <View style={styles.bottomAction}>
            <Button
              title={isSubmitting ? 'Memproses...' : 'Masuk'}
              fullWidth
              loading={isSubmitting}
              onPress={handleSubmit(onSubmit)}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
    padding: theme.spacing.lg,
    gap: theme.spacing.lg,
  },
  errorBanner: {
    borderRadius: theme.radii.alert,
    borderWidth: theme.borders.thin,
    borderColor: theme.statusColors.error.border,
    backgroundColor: theme.statusColors.error.background,
    padding: theme.spacing.md,
  },
  errorBannerText: {
    fontFamily: theme.fontFamilies.medium,
    fontSize: theme.typography.fontSizes.body,
    lineHeight: theme.typography.lineHeights.body,
    color: theme.statusColors.error.foreground,
  },
  bottomAction: {
    paddingBottom: theme.spacing.md,
  },
});
