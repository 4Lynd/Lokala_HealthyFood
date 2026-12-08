-- AlterTable
ALTER TABLE "courier_assignments" ADD COLUMN     "orderDayId" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "courier_assignments_orderDayId_key" ON "courier_assignments"("orderDayId");

-- AddForeignKey
ALTER TABLE "courier_assignments" ADD CONSTRAINT "courier_assignments_orderDayId_fkey" FOREIGN KEY ("orderDayId") REFERENCES "order_days"("id") ON DELETE CASCADE ON UPDATE CASCADE;
