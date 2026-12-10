'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AuthLoginSchema, type AuthLoginInput } from '@lokala/shared';
import { Button } from '@/components/ui/button';
import { bffLogin } from '@/lib/api-client';
import { useAuth } from '../providers';

export default function LoginPage() {
  const router = useRouter();
  const { setAuthenticatedUser } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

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
    if (res.data.user.role === 'ADMIN') {
      router.push('/admin');
      return;
    }
    router.push('/packages');
  };

  return (
    <div className="mx-auto max-w-md rounded-card border border-border bg-card p-6 shadow-sm sm:p-8">
      <h1 className="font-heading text-2xl font-semibold text-primary sm:text-3xl">
        Masuk ke Lokala
      </h1>
      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
        Gunakan akun pelanggan atau akun operasional Anda untuk melanjutkan.
      </p>

      {serverError && (
        <div
          role="alert"
          className="mt-4 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
        >
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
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
          Daftar sekarang
        </Link>
      </p>
    </div>
  );
}
