ALTER TABLE "CustomerOrder" ADD COLUMN "promotionId" UUID,
ADD COLUMN "voucherCode" TEXT,
ADD COLUMN "discountAmount" DECIMAL(18,2) NOT NULL DEFAULT 0;
