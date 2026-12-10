'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AuthLoginSchema, type AuthLoginInput } from '@lokala/shared';
import { GoogleAuthButton } from '@/components/google-auth-button';
import { Button } from '@/components/ui/button';
import { bffGoogleAuth, bffLogin, getPostAuthRedirectPath } from '@/lib/api-client';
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
  const [mockEmail, setMockEmail] = useState('pelanggan@gmail.com');
  const [mockName, setMockName] = useState('Pelanggan Lokala');
  const [isMockSubmitting, setIsMockSubmitting] = useState(false);

  const googleErrorCode = searchParams.get('googleError');
  const showMockGoogle = searchParams.get('mockGoogle') === '1';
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

  const onMockGoogleSubmit = async () => {
    setServerError(null);
    setIsMockSubmitting(true);
    try {
      const cleanEmail = mockEmail.trim();
      const cleanName = mockName.trim() || 'Pelanggan Lokala';
      const idToken = `mock-google:${cleanEmail}|mock-sub-${cleanEmail}|${cleanName}`;
      const res = await bffGoogleAuth({ idToken });
      if (!res.ok) {
        setServerError(res.message);
        return;
      }
      setAuthenticatedUser(res.data.user);
      router.push(getPostAuthRedirectPath(res.data.user));
    } finally {
      setIsMockSubmitting(false);
    }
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

      {showMockGoogle && (
        <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm">
          <p className="font-semibold text-amber-950">Simulasi Google OAuth (Mode Lokal)</p>
          <p className="mt-1 text-xs text-amber-900">
            GOOGLE_OAUTH_PROVIDER masih mode mock. Masukkan email Google simulasi untuk menguji
            alur pendaftaran & redirect.
          </p>
          <div className="mt-3 space-y-2.5">
            <input
              type="email"
              value={mockEmail}
              onChange={(e) => setMockEmail(e.target.value)}
              placeholder="nama@gmail.com"
              aria-label="Email Google simulasi"
              className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm text-foreground"
            />
            <input
              type="text"
              value={mockName}
              onChange={(e) => setMockName(e.target.value)}
              placeholder="Nama Lengkap"
              aria-label="Nama Google simulasi"
              className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm text-foreground"
            />
            <Button
              type="button"
              disabled={isMockSubmitting}
              onClick={onMockGoogleSubmit}
              className="w-full"
            >
              {isMockSubmitting ? 'Memverifikasi...' : 'Lanjutkan Simulasi Google'}
            </Button>
          </div>
        </div>
      )}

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
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            {...register('password')}
            className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
          />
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
