-- AddColumn
ALTER TABLE "refunds" ADD COLUMN "rfdNo" TEXT;

-- CreateIndex (unique; multiple NULLs allowed by default in PostgreSQL)
CREATE UNIQUE INDEX "refunds_rfdNo_key" ON "refunds"("rfdNo");