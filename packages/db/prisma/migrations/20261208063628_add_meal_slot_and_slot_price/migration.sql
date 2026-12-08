/*
  Warnings:

  - A unique constraint covering the columns `[orderId,dayOfWeek,mealSlot]` on the table `order_days` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[weeklyPackageId,dayOfWeek,mealSlot]` on the table `package_days` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "MealSlot" AS ENUM ('LUNCH', 'DINNER');

-- DropIndex
DROP INDEX "refunds_rfdNo_key";

-- AlterTable
ALTER TABLE "order_days" ADD COLUMN     "mealSlot" "MealSlot" NOT NULL DEFAULT 'LUNCH';

-- AlterTable
ALTER TABLE "package_days" ADD COLUMN     "mealSlot" "MealSlot" NOT NULL DEFAULT 'LUNCH',
ADD COLUMN     "price" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "weekly_packages" ALTER COLUMN "deliveryDays" SET DEFAULT 6;

-- CreateIndex
CREATE UNIQUE INDEX "order_day_order_day_slot_key" ON "order_days"("orderId", "dayOfWeek", "mealSlot");

-- CreateIndex
CREATE UNIQUE INDEX "package_day_package_day_slot_key" ON "package_days"("weeklyPackageId", "dayOfWeek", "mealSlot");
