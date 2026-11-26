-- AlterTable
ALTER TABLE "Message" ADD COLUMN "apiApplicationId" INTEGER;
ALTER TABLE "Message" ADD COLUMN "apiEndpoint" TEXT;

-- CreateIndex
CREATE INDEX "Message_apiApplicationId_idx" ON "Message"("apiApplicationId");