'use client';

import { useEffect, useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { jakartaDateTimeToUtc, orderDayDateString, type MealSlot } from '@lokala/shared';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { PageHeader } from '@/components/page-header';
import { Badge, Card, CardDescription, CardTitle } from '@/components/ui/card';
import { AdminSingleMenusSection } from '@/components/admin-single-menus-section';
import { apiClient, uploadAuthorizedFormData, type paths } from '@/lib/api-client';
import {
  extractApiError,
  formatDayOfWeek,
  formatJakartaDate,
  formatMealSlot,
  formatRupiah,
  menuPhotoUrl,
} from '@/lib/format';

type AdminPackageDetail =
  paths['/api/v1/admin/packages']['get']['responses']['200']['content']['application/json'][number];
type AdminPackageDay = AdminPackageDetail['packageDays'][number];

const DAYS_MON_TO_SAT = [1, 2, 3, 4, 5, 6] as const;
const MEAL_SLOTS: readonly MealSlot[] = ['LUNCH', 'DINNER'];

const CreatePackageFormSchema = z
  .object({
    name: z.string().trim().min(1, { message: 'Nama paket wajib diisi' }).max(255),
    description: z.string().max(500).optional(),
    price: z
      .number({ invalid_type_error: 'Harga referensi paket harus berupa angka' })
      .int({ message: 'Harga harus bilangan bulat' })
      .positive({ message: 'Harga harus lebih dari Rp0' })
      .max(1_000_000_000),
    weekStartDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Pilih tanggal mulai minggu' }),
    weekEndDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Pilih tanggal akhir minggu' }),
    deliveryDays: z.number().int().min(1).max(6),
    isPublished: z.boolean(),
    seedMode: z.enum(['full_week', 'single_slot']),
  })
  .refine((v) => v.weekStartDate <= v.weekEndDate, {
    path: ['weekEndDate'],
    message: 'Tanggal akhir minggu harus sama atau setelah tanggal mulai',
  });

type CreatePackageFormValues = z.infer<typeof CreatePackageFormSchema>;

const EditPackageMetaSchema = z
  .object({
    name: z.string().trim().min(1, { message: 'Nama paket wajib diisi' }).max(255),
    description: z.string().max(500).optional(),
    price: z
      .number({ invalid_type_error: 'Harga referensi paket harus berupa angka' })
      .int({ message: 'Harga harus bilangan bulat' })
      .positive({ message: 'Harga harus lebih dari Rp0' })
      .max(1_000_000_000),
    weekStartDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Pilih tanggal mulai minggu' }),
    weekEndDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Pilih tanggal akhir minggu' }),
    deliveryDays: z.number().int().min(1).max(6),
  })
  .refine((v) => v.weekStartDate <= v.weekEndDate, {
    path: ['weekEndDate'],
    message: 'Tanggal akhir minggu harus sama atau setelah tanggal mulai',
  });

type EditPackageMetaValues = z.infer<typeof EditPackageMetaSchema>;

const DaySlotEditorSchema = z.object({
  menuName: z.string().trim().min(1, { message: 'Nama menu sesi wajib diisi' }).max(200),
  description: z.string().max(400).optional(),
  price: z
    .number({ invalid_type_error: 'Harga dasar sesi harus berupa angka' })
    .int({ message: 'Harga dasar sesi harus bilangan bulat' })
    .nonnegative({ message: 'Harga dasar sesi tidak boleh negatif' })
    .max(1_000_000_000),
  dailyQuotaText: z
    .string()
    .trim()
    .regex(/^\d*$/, { message: 'Isi kuota angka bulat positif atau kosongkan' }),
  packageItems: z
    .array(
      z.object({
        menuItemName: z.string().trim().min(1, { message: 'Nama item wajib diisi' }),
      }),
    )
    .min(1, { message: 'Minimal satu item menu dalam satu box' }),
});

type DaySlotEditorValues = z.infer<typeof DaySlotEditorSchema>;

interface ActiveSlotTarget {
  packageId: string;
  dayOfWeek: number;
  mealSlot: MealSlot;
  existingDay: AdminPackageDay | null;
}

function nextMondayAndSaturdayWib(): { monday: string; saturday: string } {
  const now = new Date();
  const mondayDate = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
  const monday = orderDayDateString(mondayDate, 1);
  const saturday = orderDayDateString(jakartaDateTimeToUtc(monday, '00:00'), 6);
  return { monday, saturday };
}

function buildInitialPackageDays(mode: 'full_week' | 'single_slot') {
  if (mode === 'single_slot') {
    return [
      {
        dayOfWeek: 1,
        mealSlot: 'LUNCH' as const,
        price: 25000,
        menuName: 'Menu Senin Siang',
        description: 'Menu sehat segar dimasak pagi',
        dailyQuota: 50,
        packageItems: [
          { menuItemName: 'Nasi merah organik', itemPrice: 0 },
          { menuItemName: 'Dada ayam panggang rempah', itemPrice: 0 },
        ],
      },
    ];
  }

  const days = [];
  for (const dow of DAYS_MON_TO_SAT) {
    const dayLabel = formatDayOfWeek(dow);
    days.push({
      dayOfWeek: dow,
      mealSlot: 'LUNCH' as const,
      price: 25000,
      menuName: `Menu ${dayLabel} Siang`,
      description: `Paket makan siang sehat hari ${dayLabel}`,
      dailyQuota: 50,
      packageItems: [
        { menuItemName: 'Karbohidrat sehat', itemPrice: 0 },
        { menuItemName: 'Lauk protein utama & sayur', itemPrice: 0 },
      ],
    });
    days.push({
      dayOfWeek: dow,
      mealSlot: 'DINNER' as const,
      price: 27000,
      menuName: `Menu ${dayLabel} Malam`,
      description: `Paket makan malam sehat hari ${dayLabel}`,
      dailyQuota: 50,
      packageItems: [
        { menuItemName: 'Karbohidrat sehat', itemPrice: 0 },
        { menuItemName: 'Lauk protein malam & sup sayur', itemPrice: 0 },
      ],
    });
  }
  return days;
}

export default function AdminPackagesPage() {
  const queryClient = useQueryClient();
  const defaults = nextMondayAndSaturdayWib();

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(null);
  const [confirmDeletePkgId, setConfirmDeletePkgId] = useState<string | null>(null);
  const [confirmDeleteDayId, setConfirmDeleteDayId] = useState<string | null>(null);
  const [editingSlot, setEditingSlot] = useState<ActiveSlotTarget | null>(null);
  const [createPhotoFile, setCreatePhotoFile] = useState<File | null>(null);
  const [slotPhotoFile, setSlotPhotoFile] = useState<File | null>(null);

  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const packagesQuery = useQuery({
    queryKey: ['admin-packages'],
    queryFn: async () => {
      const res = await apiClient.GET('/api/v1/admin/packages');
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memuat daftar paket mingguan').message);
      }
      return res.data;
    },
  });

  const packages = packagesQuery.data ?? [];
  const selectedPackage =
    packages.find((pkg) => pkg.id === selectedPackageId) ?? packages[0] ?? null;

  useEffect(() => {
    if (!selectedPackageId && packages[0]) {
      setSelectedPackageId(packages[0].id);
    }
  }, [packages, selectedPackageId]);

  const createForm = useForm<CreatePackageFormValues>({
    resolver: zodResolver(CreatePackageFormSchema),
    defaultValues: {
      name: '',
      description: '',
      price: 350000,
      weekStartDate: defaults.monday,
      weekEndDate: defaults.saturday,
      deliveryDays: 6,
      isPublished: false,
      seedMode: 'full_week',
    },
  });

  const metaForm = useForm<EditPackageMetaValues>({
    resolver: zodResolver(EditPackageMetaSchema),
    defaultValues: {
      name: '',
      description: '',
      price: 350000,
      weekStartDate: defaults.monday,
      weekEndDate: defaults.saturday,
      deliveryDays: 6,
    },
  });

  useEffect(() => {
    if (!selectedPackage) return;
    metaForm.reset({
      name: selectedPackage.name,
      description: selectedPackage.description ?? '',
      price: selectedPackage.price,
      weekStartDate: orderDayDateString(new Date(selectedPackage.weekStart), 1),
      weekEndDate: orderDayDateString(new Date(selectedPackage.weekEnd), 1),
      deliveryDays: Math.min(6, Math.max(1, selectedPackage.deliveryDays)),
    });
  }, [selectedPackage, metaForm]);

  const slotForm = useForm<DaySlotEditorValues>({
    resolver: zodResolver(DaySlotEditorSchema),
    defaultValues: {
      menuName: '',
      description: '',
      price: 25000,
      dailyQuotaText: '50',
      packageItems: [{ menuItemName: 'Nasi merah' }],
    },
  });

  const itemsFieldArray = useFieldArray({
    control: slotForm.control,
    name: 'packageItems',
  });

  const openSlotEditor = (target: ActiveSlotTarget) => {
    setEditingSlot(target);
    setSlotPhotoFile(null);
    if (target.existingDay) {
      slotForm.reset({
        menuName: target.existingDay.menuName,
        description: target.existingDay.description ?? '',
        price: target.existingDay.price,
        dailyQuotaText:
          target.existingDay.dailyQuota !== null ? String(target.existingDay.dailyQuota) : '',
        packageItems:
          target.existingDay.packageItems.length > 0
            ? target.existingDay.packageItems.map((it) => ({
                menuItemName: it.menuItemName,
              }))
            : [{ menuItemName: 'Item utama' }],
      });
    } else {
      const dayLabel = formatDayOfWeek(target.dayOfWeek);
      const slotWord = target.mealSlot === 'LUNCH' ? 'Siang' : 'Malam';
      slotForm.reset({
        menuName: `Menu ${dayLabel} ${slotWord}`,
        description: `Menu sehat sesi ${slotWord.toLowerCase()} hari ${dayLabel}`,
        price: 25000,
        dailyQuotaText: '50',
        packageItems: [
          { menuItemName: 'Karbohidrat sehat' },
          { menuItemName: 'Protein & sayuran segar' },
        ],
      });
    }
  };

  const refreshPackages = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-packages'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] }),
    ]);
  };

  const createPackageMutation = useMutation({
    mutationFn: async (values: CreatePackageFormValues) => {
      const weekStartIso = jakartaDateTimeToUtc(values.weekStartDate, '00:00').toISOString();
      const weekEndIso = jakartaDateTimeToUtc(values.weekEndDate, '23:59').toISOString();
      const res = await apiClient.POST('/api/v1/admin/packages', {
        body: {
          name: values.name,
          description: values.description?.trim() ? values.description.trim() : null,
          price: values.price,
          isPublished: values.isPublished,
          weekStart: weekStartIso,
          weekEnd: weekEndIso,
          deliveryDays: values.deliveryDays,
          packageDays: buildInitialPackageDays(values.seedMode),
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal membuat paket mingguan').message);
      }
      if (createPhotoFile) {
        const fd = new FormData();
        fd.append('photo', createPhotoFile);
        await uploadAuthorizedFormData(`/api/v1/admin/packages/${res.data.id}/photo`, fd);
      }
      return res.data;
    },
    onSuccess: async (created) => {
      setErrorMessage(null);
      setBannerMessage(`Paket "${created.name}" berhasil dibuat.`);
      setShowCreateForm(false);
      setCreatePhotoFile(null);
      setSelectedPackageId(created.id);
      createForm.reset();
      await refreshPackages();
    },
    onError: (err) => {
      setBannerMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal membuat paket mingguan');
    },
  });

  const updateMetaMutation = useMutation({
    mutationFn: async (values: EditPackageMetaValues) => {
      if (!selectedPackage) {
        throw new Error('Pilih paket terlebih dahulu');
      }
      const res = await apiClient.PATCH('/api/v1/admin/packages/{id}', {
        params: { path: { id: selectedPackage.id } },
        body: {
          name: values.name,
          description: values.description?.trim() ? values.description.trim() : null,
          price: values.price,
          weekStart: jakartaDateTimeToUtc(values.weekStartDate, '00:00').toISOString(),
          weekEnd: jakartaDateTimeToUtc(values.weekEndDate, '23:59').toISOString(),
          deliveryDays: values.deliveryDays,
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal memperbarui detail paket').message);
      }
      return res.data;
    },
    onSuccess: async (updated) => {
      setErrorMessage(null);
      setBannerMessage(`Informasi paket "${updated.name}" berhasil diperbarui.`);
      await refreshPackages();
    },
    onError: (err) => {
      setBannerMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal memperbarui detail paket');
    },
  });

  const togglePublishMutation = useMutation({
    mutationFn: async (args: { id: string; publish: boolean }) => {
      const res = args.publish
        ? await apiClient.PATCH('/api/v1/admin/packages/{id}/publish', {
            params: { path: { id: args.id } },
          })
        : await apiClient.PATCH('/api/v1/admin/packages/{id}/unpublish', {
            params: { path: { id: args.id } },
          });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal mengubah status publikasi').message);
      }
      return res.data;
    },
    onSuccess: async (pkg) => {
      setErrorMessage(null);
      setBannerMessage(
        pkg.isPublished
          ? `Paket "${pkg.name}" kini DIPUBLIKASIKAN dan dapat dipesan pelanggan.`
          : `Paket "${pkg.name}" ditarik dari publikasi (pemesanan ditutup).`,
      );
      await refreshPackages();
    },
    onError: (err) => {
      setBannerMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal mengubah status publikasi');
    },
  });

  const deletePackageMutation = useMutation({
    mutationFn: async (packageId: string) => {
      const res = await apiClient.DELETE('/api/v1/admin/packages/{id}', {
        params: { path: { id: packageId } },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal menghapus paket').message);
      }
      return packageId;
    },
    onSuccess: async (deletedId) => {
      setErrorMessage(null);
      setBannerMessage('Paket mingguan berhasil dihapus.');
      setConfirmDeletePkgId(null);
      if (selectedPackageId === deletedId) {
        setSelectedPackageId(null);
      }
      await refreshPackages();
    },
    onError: (err) => {
      setBannerMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal menghapus paket');
    },
  });

  const saveSlotMutation = useMutation({
    mutationFn: async (values: DaySlotEditorValues) => {
      if (!editingSlot) {
        throw new Error('Sesi menu belum dipilih');
      }
      const quotaTrimmed = values.dailyQuotaText.trim();
      const dailyQuota = quotaTrimmed === '' ? null : Number(quotaTrimmed);
      if (dailyQuota !== null && dailyQuota <= 0) {
        throw new Error('Kuota harian harus lebih dari 0 atau dikosongkan');
      }

      const itemsPayload = values.packageItems.map((it) => ({
        menuItemName: it.menuItemName,
        itemPrice: 0,
      }));

      if (editingSlot.existingDay) {
        const res = await apiClient.PATCH('/api/v1/admin/packages/{id}/days/{dayId}', {
          params: {
            path: { id: editingSlot.packageId, dayId: editingSlot.existingDay.id },
          },
          body: {
            menuName: values.menuName,
            description: values.description?.trim() ? values.description.trim() : null,
            price: values.price,
            dailyQuota,
            packageItems: itemsPayload,
          },
        });
        if (!res.data) {
          throw new Error(extractApiError(res.error, 'Gagal memperbarui menu sesi').message);
        }
        if (slotPhotoFile) {
          const fd = new FormData();
          fd.append('photo', slotPhotoFile);
          await uploadAuthorizedFormData(
            `/api/v1/admin/packages/${editingSlot.packageId}/days/${res.data.id}/photo`,
            fd,
          );
        }
        return res.data;
      }

      const res = await apiClient.POST('/api/v1/admin/packages/{id}/days', {
        params: { path: { id: editingSlot.packageId } },
        body: {
          dayOfWeek: editingSlot.dayOfWeek,
          mealSlot: editingSlot.mealSlot,
          menuName: values.menuName,
          description: values.description?.trim() ? values.description.trim() : null,
          price: values.price,
          dailyQuota,
          packageItems: itemsPayload,
        },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal menambahkan menu sesi').message);
      }
      if (slotPhotoFile) {
        const fd = new FormData();
        fd.append('photo', slotPhotoFile);
        await uploadAuthorizedFormData(
          `/api/v1/admin/packages/${editingSlot.packageId}/days/${res.data.id}/photo`,
          fd,
        );
      }
      return res.data;
    },
    onSuccess: async (savedDay) => {
      setErrorMessage(null);
      setBannerMessage(
        `Menu ${formatDayOfWeek(savedDay.dayOfWeek)} (${formatMealSlot(savedDay.mealSlot)}) berhasil disimpan.`,
      );
      setEditingSlot(null);
      setSlotPhotoFile(null);
      await refreshPackages();
    },
    onError: (err) => {
      setBannerMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal menyimpan menu sesi');
    },
  });

  const deleteSlotMutation = useMutation({
    mutationFn: async (args: { packageId: string; dayId: string }) => {
      const res = await apiClient.DELETE('/api/v1/admin/packages/{id}/days/{dayId}', {
        params: { path: { id: args.packageId, dayId: args.dayId } },
      });
      if (!res.data) {
        throw new Error(extractApiError(res.error, 'Gagal menghapus sesi menu').message);
      }
      return res.data;
    },
    onSuccess: async () => {
      setErrorMessage(null);
      setBannerMessage('Sesi menu berhasil dihapus dari paket.');
      setConfirmDeleteDayId(null);
      await refreshPackages();
    },
    onError: (err) => {
      setBannerMessage(null);
      setErrorMessage(err instanceof Error ? err.message : 'Gagal menghapus sesi menu');
    },
  });

  return (
    <div className="space-y-8">
      <PageHeader
        title="Paket & Menu Mingguan"
        description="Susun paket langganan Senin–Sabtu (2 sesi per hari: Makan Siang & Makan Malam), tetapkan harga dasar sesi beserta rincian item per box, dan atur status publikasi."
        actions={
          <Button
            type="button"
            variant={showCreateForm ? 'outline' : 'default'}
            onClick={() => setShowCreateForm((prev) => !prev)}
          >
            {showCreateForm ? 'Tutup Form Paket Baru' : '+ Buat Paket Mingguan'}
          </Button>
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

      {/* Form Buat Paket Baru */}
      {showCreateForm && (
        <Card className="border-2 border-primary">
          <div className="space-y-1">
            <Badge tone="accent">Paket Mingguan Baru</Badge>
            <CardTitle className="pt-1 text-2xl text-primary">
              Buat Paket Langganan Mingguan
            </CardTitle>
            <CardDescription className="text-sm">
              Pilih template 12 sesi lengkap (Senin–Sabtu Siang &amp; Malam) agar kerangka menu
              langsung siap disunting per hari.
            </CardDescription>
          </div>

          <form
            onSubmit={createForm.handleSubmit((values) => createPackageMutation.mutate(values))}
            className="space-y-4 pt-2"
            noValidate
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label htmlFor="create-name" className="block text-sm font-semibold text-foreground">
                  Nama Paket Mingguan
                </label>
                <input
                  id="create-name"
                  type="text"
                  placeholder="Contoh: Paket Nusantara Sehat Minggu Ke-3"
                  {...createForm.register('name')}
                  className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
                />
                {createForm.formState.errors.name && (
                  <p className="mt-1 text-xs font-medium text-red-800">
                    {createForm.formState.errors.name.message}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="create-price"
                  className="block text-sm font-semibold text-foreground"
                >
                  Harga Fix Paket Mingguan (Rupiah)
                </label>
                <input
                  id="create-price"
                  type="number"
                  min={1000}
                  step={1000}
                  {...createForm.register('price', { valueAsNumber: true })}
                  className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Harga fix untuk seluruh paket 6 hari &times; 2 sesi (12 sesi). Jika sebagian sesi dipilih, dihitung proporsional (harga fix &divide; 12).
                </p>
                {createForm.formState.errors.price && (
                  <p className="mt-1 text-xs font-medium text-red-800">
                    {createForm.formState.errors.price.message}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="create-desc" className="block text-sm font-semibold text-foreground">
                Deskripsi Paket (Opsional)
              </label>
              <textarea
                id="create-desc"
                rows={2}
                placeholder="Penjelasan gizi seimbang, kalori rata-rata, dan bahan segar harian."
                {...createForm.register('description')}
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
              />
            </div>

            <div>
              <label htmlFor="create-pkg-photo" className="block text-sm font-semibold text-foreground">
                Foto Makanan Paket Mingguan (Opsional, JPEG/PNG/WebP maks 5 MB)
              </label>
              <input
                id="create-pkg-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setCreatePhotoFile(e.target.files?.[0] ?? null)}
                className="mt-1.5 block w-full text-sm text-muted-foreground file:mr-3 file:rounded-pill file:border file:border-border file:bg-card file:px-4 file:py-2 file:text-xs file:font-semibold file:text-foreground hover:file:bg-muted"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="create-week-start"
                  className="block text-sm font-semibold text-foreground"
                >
                  Mulai Berlaku (WIB)
                </label>
                <input
                  id="create-week-start"
                  type="date"
                  {...createForm.register('weekStartDate')}
                  className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
                />
                {createForm.formState.errors.weekStartDate && (
                  <p className="mt-1 text-xs font-medium text-red-800">
                    {createForm.formState.errors.weekStartDate.message}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="create-week-end"
                  className="block text-sm font-semibold text-foreground"
                >
                  Akhir Berlaku (WIB)
                </label>
                <input
                  id="create-week-end"
                  type="date"
                  {...createForm.register('weekEndDate')}
                  className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
                />
                {createForm.formState.errors.weekEndDate && (
                  <p className="mt-1 text-xs font-medium text-red-800">
                    {createForm.formState.errors.weekEndDate.message}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="create-delivery-days"
                  className="block text-sm font-semibold text-foreground"
                >
                  Hari Buka (1–6)
                </label>
                <input
                  id="create-delivery-days"
                  type="number"
                  min={1}
                  max={6}
                  {...createForm.register('deliveryDays', { valueAsNumber: true })}
                  className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
                />
              </div>

              <div>
                <label
                  htmlFor="create-seed-mode"
                  className="block text-sm font-semibold text-foreground"
                >
                  Template Menu Awal
                </label>
                <Controller
                  control={createForm.control}
                  name="seedMode"
                  render={({ field }) => (
                    <Select
                      id="create-seed-mode"
                      value={field.value}
                      onChange={field.onChange}
                      options={[
                        { value: 'full_week', label: '12 Sesi Lengkap (Senin–Sabtu)' },
                        { value: 'single_slot', label: '1 Sesi Awal (Senin Siang)' },
                      ]}
                      className="mt-1.5"
                    />
                  )}
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2.5 text-sm font-medium text-foreground">
              <input
                type="checkbox"
                {...createForm.register('isPublished')}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              Langsung publikasikan agar tampil ke pelanggan
            </label>

            <div className="flex flex-wrap gap-3 pt-2">
              <Button type="submit" disabled={createPackageMutation.isPending}>
                {createPackageMutation.isPending ? 'Membuat Paket...' : 'Simpan Paket Baru'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowCreateForm(false)}
              >
                Batal
              </Button>
            </div>
          </form>
        </Card>
      )}

      {packagesQuery.isLoading && (
        <Card className="border border-border">
          <p className="text-sm text-muted-foreground">Memuat daftar paket mingguan...</p>
        </Card>
      )}

      {packagesQuery.isError && (
        <div
          role="alert"
          className="rounded-card border border-red-300 bg-red-50 p-5 text-sm font-medium text-red-900"
        >
          {packagesQuery.error instanceof Error
            ? packagesQuery.error.message
            : 'Gagal memuat paket'}
        </div>
      )}

      {!packagesQuery.isLoading && packages.length === 0 && (
        <Card className="border border-border">
          <CardTitle className="text-xl text-primary">Belum Ada Paket Mingguan</CardTitle>
          <CardDescription>
            Klik tombol &ldquo;+ Buat Paket Mingguan&rdquo; di kanan atas untuk membuat menu
            pertama.
          </CardDescription>
        </Card>
      )}

      {/* Daftar Paket */}
      {packages.length > 0 && (
        <section aria-labelledby="packages-list-heading" className="space-y-4">
          <h2
            id="packages-list-heading"
            className="font-heading text-2xl font-semibold text-primary"
          >
            Daftar Paket ({packages.length})
          </h2>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {packages.map((pkg) => {
              const isSelected = selectedPackage?.id === pkg.id;
              return (
                <Card
                  key={pkg.id}
                  className={
                    isSelected ? 'border-2 border-primary' : 'border border-border'
                  }
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={
                        pkg.isPublished
                          ? 'rounded-pill bg-pill px-3.5 py-1 text-xs font-semibold text-pill-foreground'
                          : 'rounded-pill bg-muted px-3.5 py-1 text-xs font-semibold text-foreground'
                      }
                    >
                      {pkg.isPublished ? 'DIPUBLIKASIKAN (Buka)' : 'DRAF / DITUTUP'}
                    </span>
                    <span className="text-xs font-medium text-muted-foreground">
                      {pkg.packageDays.length}/12 sesi terisi
                    </span>
                  </div>

                  <CardTitle className="text-xl text-foreground sm:text-2xl">{pkg.name}</CardTitle>
                  {pkg.description && (
                    <p className="text-sm text-muted-foreground">{pkg.description}</p>
                  )}

                  <p className="text-xs font-medium text-muted-foreground sm:text-sm">
                    Periode: <strong>{formatJakartaDate(pkg.weekStart)}</strong> s/d{' '}
                    <strong>{formatJakartaDate(pkg.weekEnd)}</strong> · Referensi{' '}
                    {formatRupiah(pkg.price)}
                  </p>

                  <div className="mt-auto flex flex-wrap gap-2 border-t border-border pt-4">
                    <Button
                      type="button"
                      variant={isSelected ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => setSelectedPackageId(pkg.id)}
                    >
                      {isSelected ? 'Sedang Diedit' : 'Kelola Menu & Detail'}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={togglePublishMutation.isPending}
                      onClick={() =>
                        togglePublishMutation.mutate({
                          id: pkg.id,
                          publish: !pkg.isPublished,
                        })
                      }
                    >
                      {pkg.isPublished ? 'Tutup / Unpublish' : 'Publikasikan'}
                    </Button>

                    {confirmDeletePkgId === pkg.id ? (
                      <>
                        <button
                          type="button"
                          disabled={deletePackageMutation.isPending}
                          onClick={() => deletePackageMutation.mutate(pkg.id)}
                          className="inline-flex min-h-[42px] items-center rounded-pill border-2 border-red-700 bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                        >
                          Yakin Hapus Paket
                        </button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setConfirmDeletePkgId(null)}
                        >
                          Batal
                        </Button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePkgId(pkg.id)}
                        className="inline-flex min-h-[42px] items-center rounded-pill border-2 border-red-700 bg-transparent px-4 text-sm font-semibold text-red-800 hover:bg-red-50"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {/* Detail & Editor Menu Senin-Sabtu untuk Paket Terpilih */}
      {selectedPackage && (
        <section
          aria-labelledby="selected-pkg-heading"
          className="space-y-6 rounded-card bg-muted p-5 sm:p-7"
        >
          <div className="space-y-1">
            <Badge tone="pill">Editor Paket Aktif</Badge>
            <h2
              id="selected-pkg-heading"
              className="font-heading text-2xl font-semibold text-primary sm:text-3xl"
            >
              {selectedPackage.name}
            </h2>
            <p className="text-sm text-muted-foreground">
              Ubah informasi umum paket atau klik sesi Makan Siang / Makan Malam pada tiap hari di
              bawah untuk menyunting harga sesi, kuota, dan daftar item per box.
            </p>
          </div>

          {/* Form Ubah Metadata Paket */}
          <Card className="border border-border">
            <CardTitle className="text-lg text-primary">Informasi Umum Paket</CardTitle>
            <form
              onSubmit={metaForm.handleSubmit((values) => updateMetaMutation.mutate(values))}
              className="space-y-4 pt-1"
              noValidate
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="md:col-span-2">
                  <label htmlFor="meta-name" className="block text-xs font-semibold text-foreground">
                    Nama Paket
                  </label>
                  <input
                    id="meta-name"
                    type="text"
                    {...metaForm.register('name')}
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                  {metaForm.formState.errors.name && (
                    <p className="mt-1 text-xs font-medium text-red-800">
                      {metaForm.formState.errors.name.message}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="meta-price"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Harga Fix Paket Mingguan (Rp)
                  </label>
                  <input
                    id="meta-price"
                    type="number"
                    min={1000}
                    {...metaForm.register('price', { valueAsNumber: true })}
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="meta-desc" className="block text-xs font-semibold text-foreground">
                  Deskripsi
                </label>
                <input
                  id="meta-desc"
                  type="text"
                  {...metaForm.register('description')}
                  className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="meta-start"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Mulai Berlaku (WIB)
                  </label>
                  <input
                    id="meta-start"
                    type="date"
                    {...metaForm.register('weekStartDate')}
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
                <div>
                  <label htmlFor="meta-end" className="block text-xs font-semibold text-foreground">
                    Akhir Berlaku (WIB)
                  </label>
                  <input
                    id="meta-end"
                    type="date"
                    {...metaForm.register('weekEndDate')}
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                  {metaForm.formState.errors.weekEndDate && (
                    <p className="mt-1 text-xs font-medium text-red-800">
                      {metaForm.formState.errors.weekEndDate.message}
                    </p>
                  )}
                </div>
                <div>
                  <label
                    htmlFor="meta-days"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Hari Pengantaran (1–6)
                  </label>
                  <input
                    id="meta-days"
                    type="number"
                    min={1}
                    max={6}
                    {...metaForm.register('deliveryDays', { valueAsNumber: true })}
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 p-3">
                  <div className="flex items-center gap-3">
                    {menuPhotoUrl(selectedPackage.imagePath) ? (
                      <img
                        src={menuPhotoUrl(selectedPackage.imagePath) ?? ''}
                        alt={selectedPackage.name}
                        className="h-14 w-20 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-20 items-center justify-center rounded-lg border border-dashed border-border bg-card text-[11px] text-muted-foreground">
                        Tanpa Foto
                      </div>
                    )}
                    <div>
                      <p className="text-xs font-semibold text-foreground">Foto Paket Mingguan</p>
                      <p className="text-xs text-muted-foreground">
                        Tampil di kartu carousel halaman pelanggan.
                      </p>
                    </div>
                  </div>
                  <label className="inline-flex cursor-pointer items-center rounded-pill border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-muted">
                    Tambah / Ganti Foto Paket
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const fd = new FormData();
                          fd.append('photo', file);
                          await uploadAuthorizedFormData(
                            `/api/v1/admin/packages/${selectedPackage.id}/photo`,
                            fd,
                          );
                          setErrorMessage(null);
                          setBannerMessage('Foto paket mingguan berhasil diperbarui.');
                          await refreshPackages();
                        } catch (err) {
                          setErrorMessage(
                            err instanceof Error ? err.message : 'Gagal mengunggah foto paket',
                          );
                        }
                      }}
                    />
                  </label>
                </div>

                <Button type="submit" size="sm" disabled={updateMetaMutation.isPending}>
                  {updateMetaMutation.isPending ? 'Menyimpan...' : 'Simpan Informasi Paket'}
                </Button>
              </div>
            </form>
          </Card>

          {/* Form Editor Satu Sesi Menu (muncul ketika salah satu slot dipilih) */}
          {editingSlot && editingSlot.packageId === selectedPackage.id && (
            <Card className="border-2 border-primary">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Badge tone="accent">
                    {editingSlot.existingDay ? 'Sunting Menu Sesi' : 'Tambah Menu Sesi'} ·{' '}
                    {formatDayOfWeek(editingSlot.dayOfWeek)} ({formatMealSlot(editingSlot.mealSlot)})
                  </Badge>
                  <CardTitle className="pt-2 text-xl text-primary">
                    Menu, Harga Sesi, Kuota &amp; Item per Box
                  </CardTitle>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEditingSlot(null)}
                >
                  Tutup Editor Sesi
                </Button>
              </div>

              <form
                onSubmit={slotForm.handleSubmit((values) => saveSlotMutation.mutate(values))}
                className="space-y-4 pt-2"
                noValidate
              >
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <label
                      htmlFor="slot-menu-name"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Nama Menu Sesi
                    </label>
                    <input
                      id="slot-menu-name"
                      type="text"
                      {...slotForm.register('menuName')}
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    />
                    {slotForm.formState.errors.menuName && (
                      <p className="mt-1 text-xs font-medium text-red-800">
                        {slotForm.formState.errors.menuName.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="slot-price"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Harga Dasar Sesi per Box (Rp)
                    </label>
                    <input
                      id="slot-price"
                      type="number"
                      min={0}
                      step={500}
                      {...slotForm.register('price', { valueAsNumber: true })}
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    />
                    {slotForm.formState.errors.price && (
                      <p className="mt-1 text-xs font-medium text-red-800">
                        {slotForm.formState.errors.price.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="slot-quota"
                      className="block text-xs font-semibold text-foreground"
                    >
                      Kuota Harian (Box, Opsional)
                    </label>
                    <input
                      id="slot-quota"
                      type="text"
                      inputMode="numeric"
                      placeholder="Kosongkan bila tanpa kuota"
                      {...slotForm.register('dailyQuotaText')}
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    />
                    {slotForm.formState.errors.dailyQuotaText && (
                      <p className="mt-1 text-xs font-medium text-red-800">
                        {slotForm.formState.errors.dailyQuotaText.message}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="slot-desc"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Deskripsi Menu Sesi (Opsional)
                  </label>
                  <input
                    id="slot-desc"
                    type="text"
                    {...slotForm.register('description')}
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </div>

                <div>
                  <label htmlFor="slot-photo" className="block text-xs font-semibold text-foreground">
                    Foto Makanan Sesi (Opsional, JPEG/PNG/WebP maks 5 MB)
                  </label>
                  <div className="mt-1.5 flex flex-wrap items-center gap-3">
                    {editingSlot.existingDay?.imagePath && (
                      <img
                        src={menuPhotoUrl(editingSlot.existingDay.imagePath) ?? ''}
                        alt={editingSlot.existingDay.menuName}
                        className="h-14 w-20 rounded-lg object-cover"
                      />
                    )}
                    <input
                      id="slot-photo"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => setSlotPhotoFile(e.target.files?.[0] ?? null)}
                      className="block text-xs text-muted-foreground file:mr-3 file:rounded-pill file:border file:border-border file:bg-card file:px-3.5 file:py-1.5 file:text-xs file:font-semibold file:text-foreground hover:file:bg-muted"
                    />
                  </div>
                </div>

                {/* Daftar Item Menu per Box */}
                <div className="space-y-3 rounded-2xl border border-border bg-muted/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        Daftar Komponen Item di Dalam 1 Box
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Cukup tuliskan komponen lauk/sayur/karbohidrat; harga sudah termasuk harga fix paket / harga dasar sesi.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        itemsFieldArray.append({ menuItemName: '' })
                      }
                    >
                      + Tambah Item Box
                    </Button>
                  </div>

                  <div className="space-y-2.5">
                    {itemsFieldArray.fields.map((field, index) => (
                      <div
                        key={field.id}
                        className="grid grid-cols-1 items-start gap-2.5 sm:grid-cols-12"
                      >
                        <div className="sm:col-span-10">
                          <label
                            htmlFor={`item-name-${index}`}
                            className="sr-only"
                          >
                            Nama item {index + 1}
                          </label>
                          <input
                            id={`item-name-${index}`}
                            type="text"
                            placeholder="Nama lauk / sayur / karbohidrat"
                            {...slotForm.register(`packageItems.${index}.menuItemName`)}
                            className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
                          />
                          {slotForm.formState.errors.packageItems?.[index]?.menuItemName && (
                            <p className="mt-0.5 text-xs font-medium text-red-800">
                              {
                                slotForm.formState.errors.packageItems[index]?.menuItemName
                                  ?.message
                              }
                            </p>
                          )}
                        </div>

                        <div className="sm:col-span-2">
                          <button
                            type="button"
                            disabled={itemsFieldArray.fields.length <= 1}
                            onClick={() => itemsFieldArray.remove(index)}
                            className="inline-flex min-h-[38px] w-full items-center justify-center rounded-pill border border-red-300 bg-card px-3 text-xs font-semibold text-red-800 hover:bg-red-50 disabled:opacity-40"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <Button type="submit" size="sm" disabled={saveSlotMutation.isPending}>
                    {saveSlotMutation.isPending ? 'Menyimpan Sesi...' : 'Simpan Menu Sesi'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditingSlot(null)}
                  >
                    Batal
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* Grid Jadwal Menu Senin sampai Sabtu */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {DAYS_MON_TO_SAT.map((dow) => (
              <Card key={dow} className="border border-border p-5 sm:p-6">
                <h3 className="font-heading text-xl font-semibold text-primary sm:text-2xl">
                  {formatDayOfWeek(dow)}
                </h3>

                <div className="space-y-3 pt-1">
                  {MEAL_SLOTS.map((slot) => {
                    const foundDay =
                      selectedPackage.packageDays.find(
                        (d) => d.dayOfWeek === dow && d.mealSlot === slot,
                      ) ?? null;

                    const itemsSum = foundDay
                      ? foundDay.packageItems.reduce((acc, it) => acc + it.itemPrice, 0)
                      : 0;
                    const boxTotal = foundDay ? foundDay.price + itemsSum : 0;

                    return (
                      <div
                        key={slot}
                        className="space-y-2.5 rounded-2xl border border-border bg-muted/50 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge tone="pill">
                            {slot === 'LUNCH' ? 'Siang (LUNCH)' : 'Malam (DINNER)'}
                          </Badge>
                          {foundDay && (
                            <span className="text-sm font-semibold text-primary">
                              {formatRupiah(boxTotal)} / box
                            </span>
                          )}
                        </div>

                        {foundDay ? (
                          <>
                            <div className="flex items-start gap-3">
                              {foundDay.imagePath && (
                                <img
                                  src={menuPhotoUrl(foundDay.imagePath) ?? ''}
                                  alt={foundDay.menuName}
                                  className="h-14 w-14 shrink-0 rounded-xl object-cover"
                                />
                              )}
                              <div>
                                <p className="font-semibold text-foreground">{foundDay.menuName}</p>
                                {foundDay.description && (
                                  <p className="text-xs text-muted-foreground">
                                    {foundDay.description}
                                  </p>
                                )}
                              </div>
                            </div>

                            <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
                              {foundDay.packageItems.map((it) => (
                                <li key={it.id}>{it.menuItemName}</li>
                              ))}
                            </ul>

                            <p className="text-xs text-muted-foreground">
                              Harga dasar sesi: {formatRupiah(foundDay.price)}
                              {foundDay.dailyQuota !== null
                                ? ` · Kuota ${foundDay.dailyQuota} box`
                                : ' · Tanpa batas kuota'}
                            </p>

                            <div className="flex flex-wrap gap-2 pt-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  openSlotEditor({
                                    packageId: selectedPackage.id,
                                    dayOfWeek: dow,
                                    mealSlot: slot,
                                    existingDay: foundDay,
                                  })
                                }
                              >
                                Ubah Menu Sesi
                              </Button>

                              {confirmDeleteDayId === foundDay.id ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={deleteSlotMutation.isPending}
                                    onClick={() =>
                                      deleteSlotMutation.mutate({
                                        packageId: selectedPackage.id,
                                        dayId: foundDay.id,
                                      })
                                    }
                                    className="inline-flex min-h-[42px] items-center rounded-pill border-2 border-red-700 bg-red-700 px-3.5 text-xs font-semibold text-white hover:bg-red-800"
                                  >
                                    Konfirmasi Hapus
                                  </button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setConfirmDeleteDayId(null)}
                                  >
                                    Batal
                                  </Button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteDayId(foundDay.id)}
                                  className="inline-flex min-h-[42px] items-center rounded-pill border border-red-300 bg-card px-3.5 text-xs font-semibold text-red-800 hover:bg-red-50"
                                >
                                  Hapus Sesi
                                </button>
                              )}
                            </div>
                          </>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <span className="text-xs text-muted-foreground">
                              Sesi ini belum diatur dalam paket.
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                openSlotEditor({
                                  packageId: selectedPackage.id,
                                  dayOfWeek: dow,
                                  mealSlot: slot,
                                  existingDay: null,
                                })
                              }
                            >
                              + Isi Menu Sesi
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      <AdminSingleMenusSection />
    </div>
  );
}
