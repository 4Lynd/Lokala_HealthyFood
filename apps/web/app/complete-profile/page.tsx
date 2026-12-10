'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { UserProfileUpdateSchema, type UserProfileUpdateInput } from '@lokala/shared';
import { Button } from '@/components/ui/button';
import { apiClient, getPostAuthRedirectPath } from '@/lib/api-client';
import { useAuth } from '../providers';

export default function CompleteProfilePage() {
  const router = useRouter();
  const { user, isBootstrapping, setAuthenticatedUser } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<UserProfileUpdateInput>({
    resolver: zodResolver(UserProfileUpdateSchema),
    defaultValues: {
      name: '',
      birthDate: '',
      gender: 'FEMALE',
      phone: '',
    },
  });

  useEffect(() => {
    if (isBootstrapping) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    if (user.role !== 'USER') {
      router.replace(getPostAuthRedirectPath(user));
      return;
    }
    reset({
      name: user.name ?? '',
      birthDate: user.birthDate ?? '',
      gender: user.gender ?? 'FEMALE',
      phone: user.phone ?? '',
    });
  }, [isBootstrapping, user, router, reset]);

  const onSubmit = async (values: UserProfileUpdateInput) => {
    setServerError(null);
    const cleanedPhone = values.phone.replace(/[\s-]/g, '');
    const res = await apiClient.PATCH('/api/v1/me/profile', {
      body: {
        ...values,
        phone: cleanedPhone,
      },
    });
    if (res.error || !res.data) {
      setServerError(res.error?.error.message ?? 'Gagal menyimpan data diri');
      return;
    }
    setAuthenticatedUser(res.data);
    router.push(getPostAuthRedirectPath(res.data));
  };

  if (isBootstrapping || !user) {
    return (
      <div className="mx-auto max-w-md rounded-card border border-border bg-card p-6 text-sm text-muted-foreground shadow-sm sm:p-8">
        Memuat data akun...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md rounded-card border border-border bg-card p-6 shadow-sm sm:p-8">
      <h1 className="font-heading text-2xl font-semibold text-primary sm:text-3xl">
        Lengkapi Data Diri
      </h1>
      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
        Akun Google <span className="font-semibold text-foreground">{user.email}</span> sudah
        terverifikasi. Lengkapi data berikut sebelum mengisi alamat pengantaran.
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
          <label htmlFor="name" className="block text-sm font-semibold text-foreground">
            Nama Lengkap
          </label>
          <input
            id="name"
            type="text"
            autoComplete="name"
            placeholder="Contoh: Siti Rahma"
            {...register('name')}
            className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
          />
          {errors.name && (
            <p className="mt-1 text-xs font-medium text-red-800">{errors.name.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="birthDate" className="block text-sm font-semibold text-foreground">
            Tanggal Lahir
          </label>
          <input
            id="birthDate"
            type="date"
            {...register('birthDate')}
            className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
          />
          {errors.birthDate && (
            <p className="mt-1 text-xs font-medium text-red-800">{errors.birthDate.message}</p>
          )}
        </div>

        <div>
          <span className="block text-sm font-semibold text-foreground">Jenis Kelamin</span>
          <div className="mt-1.5 grid grid-cols-2 gap-3">
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-medium text-foreground">
              <input type="radio" value="FEMALE" {...register('gender')} />
              <span>Perempuan</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-medium text-foreground">
              <input type="radio" value="MALE" {...register('gender')} />
              <span>Laki-laki</span>
            </label>
          </div>
          {errors.gender && (
            <p className="mt-1 text-xs font-medium text-red-800">{errors.gender.message}</p>
          )}
        </div>

        <div>
          <label htmlFor="phone" className="block text-sm font-semibold text-foreground">
            Nomor Telepon (WhatsApp)
          </label>
          <input
            id="phone"
            type="tel"
            autoComplete="tel"
            placeholder="081234567890 atau +6281234567890"
            {...register('phone')}
            className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
          />
          {errors.phone && (
            <p className="mt-1 text-xs font-medium text-red-800">{errors.phone.message}</p>
          )}
        </div>

        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? 'Menyimpan...' : 'Simpan & Lanjutkan'}
        </Button>
      </form>
    </div>
  );
}
