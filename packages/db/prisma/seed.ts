import { Prisma, PrismaClient, UserRole } from "../node_modules/.prisma/client/index.js";

const prisma = new PrismaClient();

async function main() {
  // 1 akun per peran (ADMIN, CHEF, COURIER, USER)
  // Password hash dummy untuk development (argon2id hash placeholder).
  const passwordHash =
    "$argon2id$v=19$m=65536,t=3,p=4$dummy$dummy";

  const admin = await prisma.user.upsert({
    where: { email: "admin@lokala.dev" },
    update: {},
    create: {
      email: "admin@lokala.dev",
      passwordHash,
      role: UserRole.ADMIN,
      isActive: true,
    },
  });

  const chef = await prisma.user.upsert({
    where: { email: "chef@lokala.dev" },
    update: {},
    create: {
      email: "chef@lokala.dev",
      passwordHash,
      role: UserRole.CHEF,
      isActive: true,
    },
  });

  const courier = await prisma.user.upsert({
    where: { email: "courier@lokala.dev" },
    update: {},
    create: {
      email: "courier@lokala.dev",
      passwordHash,
      role: UserRole.COURIER,
      isActive: true,
    },
  });

  const user = await prisma.user.upsert({
    where: { email: "user@lokala.dev" },
    update: {},
    create: {
      email: "user@lokala.dev",
      passwordHash,
      role: UserRole.USER,
      isActive: true,
    },
  });

  // 1 paket mingguan contoh (published, 6 hari Senin-Sabtu)
  const weekStart = new Date("2026-12-07T00:00:00Z"); // Senin
  const weekEnd = new Date("2026-12-12T23:59:59Z"); // Sabtu

  const weeklyPackage = await prisma.weeklyPackage.upsert({
    where: { id: "seed-weekly-package-001" },
    update: {},
    create: {
      id: "seed-weekly-package-001",
      name: "Paket Sehat Mingguan Contoh",
      description: "Paket menu sehat untuk 1 minggu, 6 hari pengantaran (Senin-Sabtu).",
      price: 350000, // rupiah, referensi diskon per minggu (tidak dipakai hitung pesanan)
      isPublished: true,
      weekStart,
      weekEnd,
      deliveryDays: 6,
    },
  });

  // Bersihkan sisa hari di luar Senin-Sabtu (mis. baris lama dayOfWeek 7).
  await prisma.packageDay.deleteMany({
    where: { weeklyPackageId: weeklyPackage.id, dayOfWeek: { gt: 6 } },
  });

  // PackageDays (6 hari Senin-Sabtu, tiap hari LUNCH + DINNER dengan harga berbeda)
  const days = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  const lunchPrices = [40000, 42000, 41000, 43000, 40000, 45000];
  const dinnerPrices = [50000, 52000, 51000, 53000, 50000, 55000];
  for (let i = 0; i < 6; i++) {
    for (const slot of ["LUNCH", "DINNER"] as const) {
      const price = slot === "LUNCH" ? lunchPrices[i] : dinnerPrices[i];
      const dayData = {
        weeklyPackageId: weeklyPackage.id,
        dayOfWeek: i + 1,
        mealSlot: slot,
        menuName: `Menu ${days[i]} ${slot === "LUNCH" ? "Siang" : "Malam"}`,
        description: `Menu sehat ${slot === "LUNCH" ? "makan siang" : "makan malam"} untuk hari ${days[i]}`,
        dailyQuota: 50,
        price,
      };
      // Upsert agar seed aman dijalankan berulang (unique per paket + hari + sesi).
      const packageDay = await prisma.packageDay.upsert({
        where: {
          weeklyPackageId_dayOfWeek_mealSlot: {
            weeklyPackageId: weeklyPackage.id,
            dayOfWeek: i + 1,
            mealSlot: slot,
          },
        },
        update: dayData,
        create: dayData,
      });
      // Hapus item lama supaya tidak menumpuk saat seed diulang.
      await prisma.packageItem.deleteMany({ where: { packageDayId: packageDay.id } });

      // PackageItems per sesi
      const itemPrice = slot === "LUNCH" ? 15000 : 18000;
      await prisma.packageItem.create({
        data: {
          packageDayId: packageDay.id,
          menuItemName: "Nasi putih",
          itemPrice: 10000,
        },
      });
      await prisma.packageItem.create({
        data: {
          packageDayId: packageDay.id,
          menuItemName: slot === "LUNCH" ? "Ayam panggang" : "Ikan bakar",
          itemPrice: itemPrice,
        },
      });
      await prisma.packageItem.create({
        data: {
          packageDayId: packageDay.id,
          menuItemName: "Sayur bening",
          itemPrice: 12000,
        },
      });
    }
  }

  // 1 setting depot (titik dapur)
  await prisma.setting.upsert({
    where: { key: "depot" },
    update: {},
    create: {
      key: "depot",
      value: {
        name: "Dapur Lokala Pusat",
        address: "Jl. Contoh No. 123, Jakarta Pusat",
        latitude: -6.2088,
        longitude: 106.8456,
      },
      description: "Titik dapur/depot untuk geocoding dan pengelompokan zona",
    },
  });

  // Pengaturan default lainnya
  await prisma.setting.upsert({
    where: { key: "cut_off_time" },
    update: {},
    create: {
      key: "cut_off_time",
      value: { hour: 14, minute: 0, timezone: "Asia/Jakarta" },
      description: "Jam cut-off pemesanan harian (WIB)",
    },
  });

  await prisma.setting.upsert({
    where: { key: "cancellation_window_hours" },
    update: {},
    create: {
      key: "cancellation_window_hours",
      value: 12,
      description: "Batas pembatalan per hari dalam jam sebelum chef mulai masak",
    },
  });

  await prisma.setting.upsert({
    where: { key: "default_courier_capacity" },
    update: {},
    create: {
      key: "default_courier_capacity",
      value: 20,
      description: "Kapasitas default kurir (paket per trip)",
    },
  });

  await prisma.setting.upsert({
    where: { key: "zone_sector_count" },
    update: {},
    create: {
      key: "zone_sector_count",
      value: 4,
      description: "Jumlah sektor zona (4 atau 8)",
    },
  });

  // Pengaturan ongkir (dipakai POST /orders)
  await prisma.setting.upsert({
    where: { key: "free_delivery_radius_km" },
    update: {},
    create: {
      key: "free_delivery_radius_km",
      value: 10,
      description: "Radius gratis ongkir dari depot (km)",
    },
  });

  await prisma.setting.upsert({
    where: { key: "delivery_fee_per_km" },
    update: {},
    create: {
      key: "delivery_fee_per_km",
      value: 0,
      description: "Tarif ongkir per km di luar radius gratis (rupiah, 0 = belum diisi admin)",
    },
  });

  await prisma.setting.upsert({
    where: { key: "max_delivery_radius_km" },
    update: {},
    create: {
      key: "max_delivery_radius_km",
      value: Prisma.JsonNull,
      description: "Radius maksimal pengantaran (km); null = tanpa batas",
    },
  });

  await prisma.setting.upsert({
    where: { key: "payment_bank_account" },
    update: {},
    create: {
      key: "payment_bank_account",
      value: {
        bankName: "BCA",
        accountNumber: "7850861531",
        accountHolderName: "INTAN AYU SAFITRI",
      },
      description: "Rekening bank utama tujuan transfer pembayaran manual",
    },
  });

  // Jam kerja sesi (WIB): chef memasak, kurir mengantar. Bisa diubah admin lewat
  // GET/PATCH /admin/settings (termasuk dari editor jadwal di UI).
  await prisma.setting.upsert({
    where: { key: "meal_slot_windows" },
    update: {},
    create: {
      key: "meal_slot_windows",
      value: {
        LUNCH: {
          chefStart: "08:00",
          chefEnd: "10:00",
          courierStart: "10:00",
          courierEnd: "12:00",
        },
        DINNER: {
          chefStart: "13:00",
          chefEnd: "15:00",
          courierStart: "15:00",
          courierEnd: "18:00",
        },
      },
      description: "Jam kerja sesi LUNCH/DINNER untuk chef (masak) dan kurir (antar), WIB",
    },
  });

  console.log("Seed selesai:");
  console.log(`- Admin: ${admin.email}`);
  console.log(`- Chef: ${chef.email}`);
  console.log(`- Courier: ${courier.email}`);
  console.log(`- User: ${user.email}`);
  console.log(`- WeeklyPackage: ${weeklyPackage.name}`);
  console.log("- Setting: depot + default settings");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });