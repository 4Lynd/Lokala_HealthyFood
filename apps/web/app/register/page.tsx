'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AuthRegisterSchema, type AuthRegisterInput } from '@lokala/shared';
import { bffRegister } from '@/lib/api-client';
import { useAuth } from '../providers';

export default function RegisterPage() {
  const router = useRouter();
  const { setAuthenticatedUser } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AuthRegisterInput>({
    resolver: zodResolver(AuthRegisterSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: AuthRegisterInput) => {
    setServerError(null);
    const res = await bffRegister(values);
    if (!res.ok) {
      setServerError(res.message);
      return;
    }
    setAuthenticatedUser(res.data.user);
    router.push('/address');
  };

  return (
    <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-bold text-slate-900">Daftar Akun Pelanggan</h1>
      <p className="mt-1 text-sm text-slate-600">
        Setelah mendaftar, Anda akan diarahkan untuk mengisi alamat pengantaran.
      </p>

      {serverError && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {serverError}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-slate-700">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            {...register('email')}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
          />
          {errors.email && (
            <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="password" className="block text-sm font-medium text-slate-700">
            Password (minimal 8 karakter)
          </label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            {...register('password')}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
          />
          {errors.password && (
            <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {isSubmitting ? 'Mendaftarkan...' : 'Daftar'}
        </button>
      </form>

      <p className="mt-4 text-center text-sm text-slate-600">
        Sudah punya akun?{' '}
        <Link href="/login" className="font-medium text-emerald-700 hover:underline">
          Masuk
        </Link>
      </p>
    </div>
  );
}
