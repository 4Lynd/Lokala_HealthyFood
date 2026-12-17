'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AuthLoginSchema, type AuthLoginInput } from '@lokala/shared';
import { GoogleAuthButton } from '@/components/google-auth-button';
import { Button } from '@/components/ui/button';
import { bffLogin, getPostAuthRedirectPath } from '@/lib/api-client';
import { useAuth } from '../providers';

const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  cancelled: 'Login Google dibatalkan.',
  invalid_state: 'Sesi verifikasi Google kedaluwarsa. Silakan coba lagi.',
  not_configured: 'Google OAuth belum dikonfigurasi di server.',
  token_exchange: 'Gagal memverifikasi kode login Google.',
  operational_account:
    'Email ini terdaftar sebagai akun operasional (Admin/Chef/Kurir). Silakan masuk menggunakan email dan password.',
  api_unreachable: 'Layanan autentikasi sedang tidak dapat dihubungi.',
  failed: 'Autentikasi Google gagal. Silakan coba lagi.',
};

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setAuthenticatedUser } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const googleErrorCode = searchParams.get('googleError');
  const googleErrorMessage = googleErrorCode
    ? (GOOGLE_ERROR_MESSAGES[googleErrorCode] ?? GOOGLE_ERROR_MESSAGES.failed)
    : null;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AuthLoginInput>({
    resolver: zodResolver(AuthLoginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: AuthLoginInput) => {
    setServerError(null);
    const res = await bffLogin(values);
    if (!res.ok) {
      setServerError(res.message);
      return;
    }
    setAuthenticatedUser(res.data.user);
    router.push(getPostAuthRedirectPath(res.data.user));
  };

  const activeError = serverError ?? googleErrorMessage;

  return (
    <div className="mx-auto max-w-md rounded-card border border-border bg-card p-6 shadow-sm sm:p-8">
      <h1 className="font-heading text-2xl font-semibold text-primary sm:text-3xl">
        Masuk ke Lokala
      </h1>
      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
        Pelanggan dapat masuk langsung dengan Google. "Khusus" Internal masuk dengan
        email dan password.
      </p>

      {activeError && (
        <div
          role="alert"
          className="mt-4 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
        >
          {activeError}
        </div>
      )}

      <div className="mt-6">
        <GoogleAuthButton label="Masuk dengan Google (Pelanggan)" />
      </div>

      <div className="my-6 flex items-center gap-3">
        <div className="h-px flex-1 bg-border" />
        <span className="text-xs font-medium text-muted-foreground">
          Atau masuk dengan email & password
        </span>
        <div className="h-px flex-1 bg-border" />
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="block text-sm font-semibold text-foreground">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            {...register('email')}
            className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
          />
          {errors.email && (
            <p className="mt-1 text-xs font-medium text-red-800">{errors.email.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="password" className="block text-sm font-semibold text-foreground">
            Password
          </label>
          <div className="relative mt-1.5">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              {...register('password')}
              className="w-full rounded-xl border border-border bg-background py-2.5 pl-3.5 pr-11 text-sm text-foreground"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
              className="absolute inset-y-0 right-1.5 my-auto flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {showPassword ? (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  className="h-4 w-4"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                  <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                  <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                  <path d="M1 1l22 22" />
                </svg>
              ) : (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  className="h-4 w-4"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          </div>
          {errors.password && (
            <p className="mt-1 text-xs font-medium text-red-800">{errors.password.message}</p>
          )}
        </div>

        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? 'Memproses...' : 'Masuk'}
        </Button>
      </form>

      <p className="mt-5 text-center text-sm text-muted-foreground">
        Belum punya akun pelanggan?{' '}
        <Link href="/register" className="font-semibold text-primary underline">
          Daftar dengan Google
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md rounded-card border border-border bg-card p-6 text-sm text-muted-foreground shadow-sm sm:p-8">
          Memuat halaman masuk...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
