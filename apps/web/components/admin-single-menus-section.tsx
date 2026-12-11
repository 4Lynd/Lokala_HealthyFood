'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardDescription, CardTitle } from '@/components/ui/card';
import {
  apiClient,
  uploadAuthorizedFormData,
  type paths,
} from '@/lib/api-client';
import { extractApiError, formatRupiah, menuPhotoUrl } from '@/lib/format';

type SingleMenuItem =
  paths['/api/v1/admin/menus']['get']['responses']['200']['content']['application/json'][number];

const SingleMenuFormSchema = z.object({
  name: z.string().trim().min(1, { message: 'Nama menu wajib diisi' }).max(255),
  description: z.string().max(1000).optional(),
  price: z
    .number({ invalid_type_error: 'Harga harus berupa angka' })
    .int({ message: 'Harga harus bilangan bulat' })
    .positive({ message: 'Harga harus lebih dari Rp0' })
    .max(1_000_000_000),
  isPublished: z.boolean(),
});

type SingleMenuFormValues = z.infer<typeof SingleMenuFormSchema>;

export function AdminSingleMenusSection() {
  const queryClient = useQueryClient();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingMenu, setEditingMenu] = useState<SingleMenuItem | null>(null);
  const [createPhotoFile, setCreatePhotoFile] = useState<File | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const menusQuery = useQuery({
    queryKey: ['admin-single-menus'],
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/menus');
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memuat daftar menu sekali pesan').message);
      }
      return res.data;
    },
  });

  const createForm = useForm<SingleMenuFormValues>({
    resolver: zodResolver(SingleMenuFormSchema),
    defaultValues: {
      name: '',
      description: '',
      price: 35000,
      isPublished: true,
    },
  });

  const editForm = useForm<SingleMenuFormValues>({
    resolver: zodResolver(SingleMenuFormSchema),
    defaultValues: {
      name: '',
      description: '',
      price: 35000,
      isPublished: true,
    },
  });

  const refreshMenus = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin-single-menus'] });
  };

  const createMutation = useMutation({
    mutationFn: async (values: SingleMenuFormValues) => {
      const res = await apiClient.POST('/api/v1/admin/menus', {
        body: {
          name: values.name,
          description: values.description?.trim() ? values.description.trim() : null,
          price: values.price,
          isPublished: values.isPublished,
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal membuat menu sekali pesan').message);
      }
      if (createPhotoFile) {
        const fd = new FormData();
        fd.append('photo', createPhotoFile);
        await uploadAuthorizedFormData(`/api/v1/admin/menus/${res.data.id}/photo`, fd);
      }
      return res.data;
    },
    onSuccess: async (created) => {
      setErrorMessage(null);
      setBannerMessage(`Menu "${created.name}" berhasil ditambahkan.`);
      setShowCreateForm(false);
      setCreatePhotoFile(null);
      createForm.reset();
      await refreshMenus();
    },
    onError: (err) => {
      setBannerMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal membuat menu');
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (values: SingleMenuFormValues) => {
      if (!editingMenu) throw new Error('Menu belum dipilih');
      const res = await apiClient.PATCH('/api/v1/admin/menus/{id}', {
        params: { path: { id: editingMenu.id } },
        body: {
          name: values.name,
          description: values.description?.trim() ? values.description.trim() : null,
          price: values.price,
          isPublished: values.isPublished,
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memperbarui menu').message);
      }
      return res.data;
    },
    onSuccess: async (updated) => {
      setErrorMessage(null);
      setBannerMessage(`Menu "${updated.name}" berhasil diperbarui.`);
      setEditingMenu(null);
      await refreshMenus();
    },
    onError: (err) => {
      setBannerMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal memperbarui menu');
    },
  });

  const uploadPhotoMutation = useMutation({
    mutationFn: async ({ menuId, file }: { menuId: string; file: File }) => {
      const fd = new FormData();
      fd.append('photo', file);
      return uploadAuthorizedFormData<SingleMenuItem>(`/api/v1/admin/menus/${menuId}/photo`, fd);
    },
    onSuccess: async (updated) => {
      setErrorMessage(null);
      setBannerMessage(`Foto menu "${updated.name}" berhasil diperbarui.`);
      await refreshMenus();
    },
    onError: (err) => {
      setBannerMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal mengunggah foto menu');
    },
  });

  const togglePublishMutation = useMutation({
    mutationFn: async (menu: SingleMenuItem) => {
      const res = await apiClient.PATCH('/api/v1/admin/menus/{id}', {
        params: { path: { id: menu.id } },
        body: { isPublished: !menu.isPublished },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal mengubah status publikasi').message);
      }
      return res.data;
    },
    onSuccess: async (updated) => {
      setErrorMessage(null);
      setBannerMessage(
        updated.isPublished
          ? `Menu "${updated.name}" kini DIPUBLIKASIKAN.`
          : `Menu "${updated.name}" ditarik dari publikasi.`,
      );
      await refreshMenus();
    },
    onError: (err) => {
      setBannerMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal mengubah status publikasi');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (menuId: string) => {
      const res = await apiClient.DELETE('/api/v1/admin/menus/{id}', {
        params: { path: { id: menuId } },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal menghapus menu').message);
      }
      return menuId;
    },
    onSuccess: async () => {
      setErrorMessage(null);
      setBannerMessage('Menu sekali pesan berhasil dihapus.');
      setConfirmDeleteId(null);
      await refreshMenus();
    },
    onError: (err) => {
      setBannerMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal menghapus menu');
    },
  });

  const menus = menusQuery.data ?? [];

  return (
    <section className="space-y-4 border-t border-border pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-2xl font-semibold text-primary">
            Menu Makanan Sekali Pesan
          </h2>
          <p className="text-sm text-muted-foreground">
            Menu satuan yang tampil di bawah paket mingguan untuk dipesan per tanggal &amp; sesi.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setShowCreateForm((v) => !v);
            setEditingMenu(null);
          }}
        >
          {showCreateForm ? 'Tutup Form Menu Baru' : '+ Tambah Menu Sekali Pesan'}
        </Button>
      </div>

      {bannerMessage && (
        <div
          role="status"
          className="rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm font-medium text-primary"
        >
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

      {showCreateForm && (
        <Card className="border-2 border-primary">
          <CardTitle className="text-xl text-primary">Tambah Menu Sekali Pesan</CardTitle>
          <CardDescription>
            Pelanggan dapat memilih menu ini di daftar bawah, lalu memilih tanggal dan sesi makan.
          </CardDescription>
          <form
            onSubmit={createForm.handleSubmit((values) => createMutation.mutate(values))}
            className="space-y-4 pt-2"
            noValidate
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="single-menu-name" className="block text-sm font-semibold">
                  Nama Makanan
                </label>
                <input
                  id="single-menu-name"
                  type="text"
                  placeholder="Contoh: Ayam Bakar Sambal Matah"
                  {...createForm.register('name')}
                  className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm"
                />
                {createForm.formState.errors.name && (
                  <p className="mt-1 text-xs font-medium text-red-800">
                    {createForm.formState.errors.name.message}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="single-menu-price" className="block text-sm font-semibold">
                  Harga per Box (Rupiah)
                </label>
                <input
                  id="single-menu-price"
                  type="number"
                  min={1000}
                  step={500}
                  {...createForm.register('price', { valueAsNumber: true })}
                  className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm"
                />
                {createForm.formState.errors.price && (
                  <p className="mt-1 text-xs font-medium text-red-800">
                    {createForm.formState.errors.price.message}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="single-menu-desc" className="block text-sm font-semibold">
                Deskripsi Makanan (Opsional)
              </label>
              <textarea
                id="single-menu-desc"
                rows={2}
                placeholder="Komposisi lauk, sayur, dan keterangan porsi."
                {...createForm.register('description')}
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="single-menu-photo" className="block text-sm font-semibold">
                Foto Makanan (JPEG/PNG/WebP, maks 5 MB)
              </label>
              <input
                id="single-menu-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setCreatePhotoFile(e.target.files?.[0] ?? null)}
                className="mt-1.5 block w-full text-sm text-muted-foreground file:mr-3 file:rounded-pill file:border file:border-border file:bg-card file:px-4 file:py-2 file:text-xs file:font-semibold file:text-foreground hover:file:bg-muted"
              />
            </div>

            <label className="flex items-center gap-2.5 text-sm font-medium">
              <input
                type="checkbox"
                {...createForm.register('isPublished')}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              Langsung publikasikan agar tampil ke pelanggan
            </label>

            <div className="flex flex-wrap gap-3">
              <Button type="submit" size="sm" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Menyimpan...' : 'Simpan Menu Baru'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowCreateForm(false)}
              >
                Batal
              </Button>
            </div>
          </form>
        </Card>
      )}

      {editingMenu && (
        <Card className="border-2 border-accent">
          <CardTitle className="text-xl text-primary">
            Sunting Menu: {editingMenu.name}
          </CardTitle>
          <form
            onSubmit={editForm.handleSubmit((values) => updateMutation.mutate(values))}
            className="space-y-4 pt-2"
            noValidate
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="edit-single-name" className="block text-sm font-semibold">
                  Nama Makanan
                </label>
                <input
                  id="edit-single-name"
                  type="text"
                  {...editForm.register('name')}
                  className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="edit-single-price" className="block text-sm font-semibold">
                  Harga per Box (Rupiah)
                </label>
                <input
                  id="edit-single-price"
                  type="number"
                  min={1000}
                  step={500}
                  {...editForm.register('price', { valueAsNumber: true })}
                  className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>
            <div>
              <label htmlFor="edit-single-desc" className="block text-sm font-semibold">
                Deskripsi
              </label>
              <textarea
                id="edit-single-desc"
                rows={2}
                {...editForm.register('description')}
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <Button type="submit" size="sm" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setEditingMenu(null)}
              >
                Batal
              </Button>
            </div>
          </form>
        </Card>
      )}

      {menus.length === 0 ? (
        <Card className="border border-border p-5 text-sm text-muted-foreground">
          Belum ada menu sekali pesan. Klik &ldquo;+ Tambah Menu Sekali Pesan&rdquo; untuk menambahkan.
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {menus.map((menu) => {
            const photoSrc = menuPhotoUrl(menu.imagePath);
            return (
              <Card key={menu.id} className="flex flex-col justify-between border border-border p-4">
                <div className="space-y-3">
                  {photoSrc ? (
                    <img
                      src={photoSrc}
                      alt={menu.name}
                      className="h-40 w-full rounded-xl object-cover"
                    />
                  ) : (
                    <div className="flex h-40 w-full items-center justify-center rounded-xl border border-dashed border-border bg-muted/40 text-xs text-muted-foreground">
                      Belum ada foto makanan
                    </div>
                  )}

                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-foreground">{menu.name}</h3>
                      <p className="text-sm font-semibold text-primary">
                        {formatRupiah(menu.price)} / box
                      </p>
                    </div>
                    <Badge tone={menu.isPublished ? 'accent' : 'pill'}>
                      {menu.isPublished ? 'Publik' : 'Draf'}
                    </Badge>
                  </div>

                  {menu.description && (
                    <p className="text-xs text-muted-foreground">{menu.description}</p>
                  )}
                </div>

                <div className="space-y-2 pt-4">
                  <label className="inline-flex w-full cursor-pointer items-center justify-center rounded-pill border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted">
                    {uploadPhotoMutation.isPending ? 'Mengunggah...' : 'Tambah / Ganti Foto Makanan'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          uploadPhotoMutation.mutate({ menuId: menu.id, file });
                        }
                      }}
                    />
                  </label>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditingMenu(menu);
                        editForm.reset({
                          name: menu.name,
                          description: menu.description ?? '',
                          price: menu.price,
                          isPublished: menu.isPublished,
                        });
                      }}
                    >
                      Sunting
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={togglePublishMutation.isPending}
                      onClick={() => togglePublishMutation.mutate(menu)}
                    >
                      {menu.isPublished ? 'Tarik' : 'Publikasikan'}
                    </Button>

                    {confirmDeleteId === menu.id ? (
                      <button
                        type="button"
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(menu.id)}
                        className="rounded-pill bg-red-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-900"
                      >
                        Konfirmasi Hapus
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(menu.id)}
                        className="rounded-pill border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-50"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
