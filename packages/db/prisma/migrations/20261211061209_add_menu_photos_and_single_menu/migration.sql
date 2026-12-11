-- AlterTable
ALTER TABLE "order_days" ADD COLUMN     "singleMenuId" TEXT;

-- AlterTable
ALTER TABLE "orders" ALTER COLUMN "weeklyPackageId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "package_days" ADD COLUMN     "imagePath" TEXT;

-- AlterTable
ALTER TABLE "package_items" ALTER COLUMN "itemPrice" SET DEFAULT 0;

-- AlterTable
ALTER TABLE "weekly_packages" ADD COLUMN     "imagePath" TEXT;

-- CreateTable
CREATE TABLE "single_menus" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price" INTEGER NOT NULL,
    "imagePath" TEXT,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "single_menus_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "single_menu_is_published_idx" ON "single_menus"("isPublished");

-- CreateIndex
CREATE INDEX "order_day_single_menu_id_idx" ON "order_days"("singleMenuId");

-- AddForeignKey
ALTER TABLE "order_days" ADD CONSTRAINT "order_days_singleMenuId_fkey" FOREIGN KEY ("singleMenuId") REFERENCES "single_menus"("id") ON DELETE SET NULL ON UPDATE CASCADE;
