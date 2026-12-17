'use client';

import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  AdminUserCreateBodySchema,
  type AdminUserCreateInput,
  type Role,
} from '@lokala/shared';
import { useAuth } from '@/app/providers';
import { SPRING_TAB, TabPanelTransition } from '@/components/motion/primitives';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { PageHeader } from '@/components/page-header';
import { Badge, Card, CardDescription, CardTitle } from '@/components/ui/card';
import { apiClient } from '@/lib/api-client';
import { extractApiError, formatJakartaDateTime, formatUserRole } from '@/lib/format';

const ALL_ROLES: readonly Role[] = ['ADMIN', 'CHEF', 'COURIER', 'USER'];
const AUDIT_ENTITY_TYPES = [
  '',
  'Setting',
  'WeeklyPackage',
  'PackageDay',
  'CourierAssignment',
  'Refund',
  'User',
];

function summarizeAuditJson(value: unknown): string {
  if (value === null || value === undefined) return '-';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  try {
    const text = JSON.stringify(value);
    return text.length > 180 ? `${text.slice(0, 177)}...` : text;
  } catch {
    return '-';
  }
}

export default function AdminUsersAndAuditPage() {
  const { user: currentAdmin } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<'users' | 'audit'>('users');
  const [roleFilter, setRoleFilter] = useState<'' | Role>('');
  const [activeFilter, setActiveFilter] = useState<'' | 'true' | 'false'>('');
  const [showCreateUser, setShowCreateUser] = useState(false);

  const [roleDrafts, setRoleDrafts] = useState<Record<string, Role>>({});
  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [entityTypeFilter, setEntityTypeFilter] = useState('');
  const [auditLimit, setAuditLimit] = useState(50);

  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const usersQuery = useQuery({
    queryKey: ['admin-users', roleFilter, activeFilter],
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/users', {
        params: {
          query: {
            ...(roleFilter ? { role: roleFilter } : {}),
            ...(activeFilter ? { isActive: activeFilter } : {}),
          },
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memuat daftar akun pengguna').message);
      }
      return res.data;
    },
  });

  const auditLogsQuery = useQuery({
    queryKey: ['admin-audit-logs', entityTypeFilter, auditLimit],
    enabled: activeTab === 'audit',
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/audit-logs', {
        params: {
          query: {
            ...(entityTypeFilter ? { entityType: entityTypeFilter } : {}),
            limit: auditLimit,
          },
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memuat riwayat audit log').message);
      }
      return res.data;
    },
  });

  const createForm = useForm<AdminUserCreateInput>({
    resolver: zodResolver(AdminUserCreateBodySchema),
    defaultValues: {
      email: '',
      password: '',
      role: 'COURIER',
    },
  });

  const refreshAdminUserQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-active-couriers'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-couriers-list'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] }),
    ]);
  };

  const createUserMutation = useMutation({
    mutationFn: async (values: AdminUserCreateInput) => {
      const res = await apiClient.POST('/api/v1/admin/users', {
        body: values,
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal membuat akun baru').message);
      }
      return res.data;
    },
    onSuccess: async (created) => {
      setErrorMessage(null);
      setBannerMessage(
        `Akun baru "${created.email}" (${formatUserRole(created.role)}) berhasil dibuat.`,
      );
      setShowCreateUser(false);
      createForm.reset({ email: '', password: '', role: 'COURIER' });
      await refreshAdminUserQueries();
    },
    onError: (err) => {
      setBannerMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal membuat akun baru');
    },
  });

  const updateUserMutation = useMutation({
    mutationFn: async (args: {
      userId: string;
      role?: Role;
      isActive?: boolean;
      newPassword?: string;
    }) => {
      setBusyUserId(args.userId);
      const res = await apiClient.PATCH('/api/v1/admin/users/{id}', {
        params: { path: { id: args.userId } },
        body: {
          ...(args.role !== undefined ? { role: args.role } : {}),
          ...(args.isActive !== undefined ? { isActive: args.isActive } : {}),
          ...(args.newPassword !== undefined ? { newPassword: args.newPassword } : {}),
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memperbarui akun pengguna').message);
      }
      return { updated: res.data, wasPasswordReset: args.newPassword !== undefined };
    },
    onSuccess: async ({ updated, wasPasswordReset }) => {
      setBusyUserId(null);
      setErrorMessage(null);
      setResetUserId(null);
      setNewPasswordInput('');
      setBannerMessage(
        wasPasswordReset
          ? `Password akun "${updated.email}" berhasil direset dan seluruh sesi aktifnya telah dicabut.`
          : `Akun "${updated.email}" berhasil diperbarui (${formatUserRole(updated.role)} · ${updated.isActive ? 'Aktif' : 'Nonaktif'}).`,
      );
      await refreshAdminUserQueries();
    },
    onError: (err) => {
      setBusyUserId(null);
      setBannerMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal memperbarui akun pengguna');
    },
  });

  const handleConfirmPasswordReset = (targetUserId: string) => {
    if (newPasswordInput.length < 8) {
      setErrorMessage('Password baru minimal 8 karakter.');
      return;
    }
    updateUserMutation.mutate({
      userId: targetUserId,
      newPassword: newPasswordInput,
    });
  };

  const users = usersQuery.data ?? [];
  const auditLogs = auditLogsQuery.data ?? [];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Manajemen Akun & Audit Log"
        description="Kelola akun seluruh peran (Admin, Chef, Kurir, Pelanggan), reset password dengan pencabutan sesi otomatis, serta pantau jejak audit perubahan sistem."
        actions={
          <div
            className="inline-flex flex-wrap gap-1.5 rounded-2xl border border-border bg-card p-1"
            role="tablist"
            aria-label="Pilih tampilan"
          >
            {(
              [
                { id: 'users', label: 'Kelola Akun Pengguna' },
                { id: 'audit', label: 'Riwayat Audit Log' },
              ] as const
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={
                    isActive
                      ? 'relative min-h-[40px] rounded-xl px-4 py-1.5 text-sm font-semibold text-primary-foreground transition-colors'
                      : 'relative min-h-[40px] rounded-xl px-4 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted/60'
                  }
                >
                  {isActive && (
                    <motion.span
                      layoutId="admin-users-tab-indicator"
                      transition={SPRING_TAB}
                      className="absolute inset-0 rounded-xl bg-primary shadow-sm"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        }
      />

      {bannerMessage && (
        <div className="rounded-2xl border border-primary/30 bg-pill px-4 py-3 text-sm font-medium text-pill-foreground">
          {bannerMessage}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900"
        >
          {errorMessage}
        </div>
      )}

      <TabPanelTransition tabKey={activeTab}>
        {activeTab === 'users' ? (
        <div className="space-y-6">
          {/* Bar Filter & Tombol Tambah Akun */}
          <Card className="border border-border bg-muted/60">
            <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="filter-user-role"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Filter Peran
                  </label>
                  <Select
                    id="filter-user-role"
                    value={roleFilter}
                    onChange={(val) => {
                      if (
                        val === '' ||
                        val === 'ADMIN' ||
                        val === 'CHEF' ||
                        val === 'COURIER' ||
                        val === 'USER'
                      ) {
                        setRoleFilter(val);
                      }
                    }}
                    options={[
                      { value: '', label: 'Semua Peran' },
                      ...ALL_ROLES.map((r) => ({
                        value: r,
                        label: `${r} — ${formatUserRole(r)}`,
                      })),
                    ]}
                    className="mt-1"
                  />
                </div>

                <div>
                  <label
                    htmlFor="filter-user-active"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Status Akun
                  </label>
                  <Select
                    id="filter-user-active"
                    value={activeFilter}
                    onChange={(val) => {
                      if (val === '' || val === 'true' || val === 'false') {
                        setActiveFilter(val);
                      }
                    }}
                    options={[
                      { value: '', label: 'Semua Status' },
                      { value: 'true', label: 'Aktif' },
                      { value: 'false', label: 'Nonaktif' },
                    ]}
                    className="mt-1"
                  />
                </div>
              </div>

              <Button
                type="button"
                variant={showCreateUser ? 'outline' : 'default'}
                onClick={() => setShowCreateUser((prev) => !prev)}
              >
                {showCreateUser ? 'Tutup Form Akun Baru' : '+ Tambah Akun Baru'}
              </Button>
            </div>
          </Card>

          {/* Form Tambah Akun Baru */}
          {showCreateUser && (
            <Card className="border-2 border-primary">
              <div className="space-y-1">
                <Badge tone="accent">Akun Operasional / Pelanggan Baru</Badge>
                <CardTitle className="pt-1 text-2xl text-primary">
                  Buat Akun Pengguna Baru
                </CardTitle>
                <CardDescription className="text-sm">
                  Password disimpan dengan hash argon2id di server dan tidak pernah dicatat ke log.
                </CardDescription>
              </div>

              <form
                onSubmit={createForm.handleSubmit((values) => createUserMutation.mutate(values))}
                className="space-y-4 pt-2"
                noValidate
              >
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <label
                      htmlFor="new-user-email"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Alamat Email
                    </label>
                    <input
                      id="new-user-email"
                      type="email"
                      placeholder="kurir2@lokala.id"
                      {...createForm.register('email')}
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
                    />
                    {createForm.formState.errors.email && (
                      <p className="mt-1 text-xs font-medium text-red-800">
                        {createForm.formState.errors.email.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="new-user-role"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Peran Akun
                    </label>
                    <Controller
                      control={createForm.control}
                      name="role"
                      render={({ field }) => (
                        <Select
                          id="new-user-role"
                          value={field.value}
                          onChange={field.onChange}
                          options={ALL_ROLES.map((r) => ({
                            value: r,
                            label: `${r} — ${formatUserRole(r)}`,
                          }))}
                          className="mt-1"
                        />
                      )}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="new-user-password"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Password Awal (min. 8 karakter)
                    </label>
                    <input
                      id="new-user-password"
                      type="password"
                      autoComplete="new-password"
                      {...createForm.register('password')}
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
                    />
                    {createForm.formState.errors.password && (
                      <p className="mt-1 text-xs font-medium text-red-800">
                        {createForm.formState.errors.password.message}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <Button type="submit" disabled={createUserMutation.isPending}>
                    {createUserMutation.isPending ? 'Membuat Akun...' : 'Simpan Akun Baru'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowCreateUser(false)}
                  >
                    Batal
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {usersQuery.isLoading && (
            <Card className="border border-border">
              <p className="text-sm text-muted-foreground">Memuat daftar akun pengguna...</p>
            </Card>
          )}

          {usersQuery.isError && (
            <div
              role="alert"
              className="rounded-card border border-red-300 bg-red-50 p-5 text-sm font-medium text-red-900"
            >
              {usersQuery.error instanceof Error
                ? usersQuery.error.message
                : 'Gagal memuat akun pengguna'}
            </div>
          )}

          <div className="space-y-3">
            {users.map((item) => {
              const isSelf = currentAdmin?.id === item.id;
              const isBusy = updateUserMutation.isPending && busyUserId === item.id;
              const selectedRole = roleDrafts[item.id] ?? item.role;

              return (
                <Card key={item.id} className="border border-border p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={item.role === 'ADMIN' ? 'accent' : 'pill'}>
                          {item.role} · {formatUserRole(item.role)}
                        </Badge>
                        <span
                          className={
                            item.isActive
                              ? 'rounded-pill bg-pill px-3 py-1 text-xs font-semibold text-pill-foreground'
                              : 'rounded-pill bg-red-100 px-3 py-1 text-xs font-semibold text-red-900'
                          }
                        >
                          {item.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                        {isSelf && (
                          <span className="rounded-pill bg-muted px-3 py-1 text-xs font-semibold text-foreground">
                            Akun Anda Saat Ini
                          </span>
                        )}
                      </div>

                      <p className="font-heading text-lg font-semibold text-foreground sm:text-xl">
                        {item.email}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Terdaftar {formatJakartaDateTime(item.createdAt)} WIB
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!isSelf && (
                        <>
                          <label htmlFor={`role-${item.id}`} className="sr-only">
                            Ubah peran untuk {item.email}
                          </label>
                          <Select
                            id={`role-${item.id}`}
                            ariaLabel={`Ubah peran untuk ${item.email}`}
                            value={selectedRole}
                            onChange={(v) => {
                              if (
                                v === 'ADMIN' ||
                                v === 'CHEF' ||
                                v === 'COURIER' ||
                                v === 'USER'
                              ) {
                                setRoleDrafts((prev) => ({ ...prev, [item.id]: v }));
                              }
                            }}
                            options={ALL_ROLES.map((r) => ({
                              value: r,
                              label: r,
                            }))}
                            className="min-w-[120px]"
                          />

                          {selectedRole !== item.role && (
                            <Button
                              type="button"
                              variant="default"
                              size="sm"
                              disabled={isBusy}
                              onClick={() =>
                                updateUserMutation.mutate({
                                  userId: item.id,
                                  role: selectedRole,
                                })
                              }
                            >
                              Simpan Peran
                            </Button>
                          )}

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() =>
                              updateUserMutation.mutate({
                                userId: item.id,
                                isActive: !item.isActive,
                              })
                            }
                          >
                            {item.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                          </Button>
                        </>
                      )}

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => {
                          setResetUserId((prev) => (prev === item.id ? null : item.id));
                          setNewPasswordInput('');
                        }}
                      >
                        {resetUserId === item.id ? 'Batal Reset' : 'Reset Password'}
                      </Button>
                    </div>
                  </div>

                  {resetUserId === item.id && (
                    <div className="mt-2 flex flex-col gap-2.5 rounded-2xl border border-border bg-muted/60 p-4 sm:flex-row sm:items-center">
                      <label htmlFor={`reset-pw-${item.id}`} className="sr-only">
                        Password baru untuk {item.email}
                      </label>
                      <input
                        id={`reset-pw-${item.id}`}
                        type="password"
                        autoComplete="new-password"
                        value={newPasswordInput}
                        onChange={(e) => setNewPasswordInput(e.target.value)}
                        placeholder="Password baru minimal 8 karakter (mencabut semua sesi aktif)"
                        className="min-h-[42px] flex-1 rounded-xl border border-border bg-card px-3.5 py-2 text-sm text-foreground"
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleConfirmPasswordReset(item.id)}
                      >
                        {isBusy ? 'Menyimpan...' : 'Simpan Password Baru'}
                      </Button>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Filter Audit Log */}
          <Card className="border border-border bg-muted/60">
            <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="audit-entity-filter"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Tipe Entitas
                  </label>
                  <Select
                    id="audit-entity-filter"
                    value={entityTypeFilter}
                    onChange={setEntityTypeFilter}
                    options={AUDIT_ENTITY_TYPES.map((et) => ({
                      value: et,
                      label: et || 'Semua Entitas',
                    }))}
                    className="mt-1"
                  />
                </div>

                <div>
                  <label
                    htmlFor="audit-limit"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Jumlah Baris Terbaru
                  </label>
                  <Select
                    id="audit-limit"
                    value={String(auditLimit)}
                    onChange={(val) => setAuditLimit(Number(val))}
                    options={[
                      { value: '25', label: '25 entri terbaru' },
                      { value: '50', label: '50 entri terbaru' },
                      { value: '100', label: '100 entri terbaru' },
                    ]}
                    className="mt-1"
                  />
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void auditLogsQuery.refetch()}
                disabled={auditLogsQuery.isFetching}
              >
                {auditLogsQuery.isFetching ? 'Memuat...' : 'Segarkan Audit Log'}
              </Button>
            </div>
          </Card>

          {auditLogsQuery.isLoading && (
            <Card className="border border-border">
              <p className="text-sm text-muted-foreground">Memuat riwayat audit log...</p>
            </Card>
          )}

          {auditLogsQuery.isError && (
            <div
              role="alert"
              className="rounded-card border border-red-300 bg-red-50 p-5 text-sm font-medium text-red-900"
            >
              {auditLogsQuery.error instanceof Error
                ? auditLogsQuery.error.message
                : 'Gagal memuat riwayat audit log'}
            </div>
          )}

          {!auditLogsQuery.isLoading && auditLogs.length === 0 && (
            <Card className="border border-border">
              <CardTitle className="text-xl text-primary">Belum Ada Riwayat Audit</CardTitle>
              <CardDescription>
                Belum ditemukan catatan perubahan untuk filter entitas yang dipilih.
              </CardDescription>
            </Card>
          )}

          <div className="space-y-3">
            {auditLogs.map((log) => (
              <Card key={log.id} className="border border-border p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="pill">{log.action}</Badge>
                    <span className="rounded-pill bg-muted px-3 py-1 text-xs font-semibold text-foreground">
                      {log.entityType}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      #{log.entityId.slice(0, 14)}
                    </span>
                  </div>
                  <span className="text-xs font-medium text-muted-foreground">
                    {formatJakartaDateTime(log.createdAt)} WIB
                  </span>
                </div>

                <p className="text-sm text-foreground">
                  Pelaku: <strong>{log.actorEmail ?? log.userId ?? 'Sistem'}</strong>
                </p>

                <div className="grid grid-cols-1 gap-2 text-xs md:grid-cols-2">
                  <div className="rounded-xl border border-border bg-muted/50 p-2.5">
                    <span className="font-semibold text-muted-foreground">Nilai Sebelumnya: </span>
                    <span className="break-all font-mono text-foreground">
                      {summarizeAuditJson(log.oldValues)}
                    </span>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/50 p-2.5">
                    <span className="font-semibold text-muted-foreground">Nilai Baru: </span>
                    <span className="break-all font-mono text-foreground">
                      {summarizeAuditJson(log.newValues)}
                    </span>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}
      </TabPanelTransition>
    </div>
  );
}
