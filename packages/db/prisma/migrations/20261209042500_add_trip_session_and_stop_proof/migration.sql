-- DropIndex (digantikan oleh unique index pada kolom yang sama)
DROP INDEX "trip_stop_order_day_id_idx";

-- AlterTable (tabel kosong di dev dan test, kolom wajib aman tanpa backfill)
ALTER TABLE "trip_stops" ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "proofPhotoPath" TEXT,
ADD COLUMN     "quantity" INTEGER NOT NULL;

-- AlterTable
ALTER TABLE "trips" ADD COLUMN     "date" DATE NOT NULL,
ADD COLUMN     "mealSlot" "MealSlot" NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "trip_stop_order_day_id_key" ON "trip_stops"("orderDayId");

-- CreateIndex
CREATE INDEX "trip_courier_date_idx" ON "trips"("courierId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "trip_courier_date_slot_key" ON "trips"("courierId", "date", "mealSlot");
