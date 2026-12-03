import { PrismaClient, UserRole } from "../node_modules/.prisma/client";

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

  // 1 paket mingguan contoh (published, 7 hari)
  const weekStart = new Date("2026-12-07T00:00:00Z"); // Senin
  const weekEnd = new Date("2026-12-13T23:59:59Z"); // Minggu

  const weeklyPackage = await prisma.weeklyPackage.upsert({
    where: { id: "seed-weekly-package-001" },
    update: {},
    create: {
      id: "seed-weekly-package-001",
      name: "Paket Sehat Mingguan Contoh",
      description: "Paket menu sehat untuk 1 minggu, 7 hari pengantaran.",
      price: 350000, // rupiah
      isPublished: true,
      weekStart,
      weekEnd,
      deliveryDays: 7,
    },
  });

  // PackageDays (7 hari)
  const days = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
  for (let i = 0; i < 7; i++) {
    const packageDay = await prisma.packageDay.create({
      data: {
        weeklyPackageId: weeklyPackage.id,
        dayOfWeek: i + 1,
        menuName: `Menu ${days[i]}`,
        description: `Menu sehat untuk hari ${days[i]}`,
        dailyQuota: 50,
      },
    });

    // PackageItems per hari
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
        menuItemName: "Ayam panggang",
        itemPrice: 25000,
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