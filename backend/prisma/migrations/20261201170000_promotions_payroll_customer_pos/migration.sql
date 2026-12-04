-- Ensure Customer table exists (if DB was migrated without db push) and add city / address
CREATE TABLE IF NOT EXISTS "Customer" (
    "id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "passwordHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Customer_phone_key" ON "Customer"("phone");

ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "city" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "address" TEXT NOT NULL DEFAULT '';

-- Create Promotion table (3 categories: ORDER | PRODUCT | VOUCHER)
CREATE TABLE IF NOT EXISTS "Promotion" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'ORDER',
    "discountType" TEXT NOT NULL DEFAULT 'PERCENT',
    "discountValue" DECIMAL(18,2) NOT NULL,
    "minOrderAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "maxDiscountAmount" DECIMAL(18,2),
    "productId" UUID,
    "usageLimit" INTEGER,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "startAt" TIMESTAMPTZ(3) NOT NULL,
    "endAt" TIMESTAMPTZ(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "description" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Promotion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Promotion_code_key" ON "Promotion"("code");
CREATE INDEX IF NOT EXISTS "Promotion_category_status_idx" ON "Promotion"("category", "status");
CREATE INDEX IF NOT EXISTS "Promotion_productId_idx" ON "Promotion"("productId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Promotion_productId_fkey') THEN
    ALTER TABLE "Promotion" ADD CONSTRAINT "Promotion_productId_fkey"
      FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- Extend Sale table with member customer & promotion/voucher fields
ALTER TABLE "Sale" ADD COLUMN IF NOT EXISTS "customerId" UUID;
ALTER TABLE "Sale" ADD COLUMN IF NOT EXISTS "promotionId" UUID;
ALTER TABLE "Sale" ADD COLUMN IF NOT EXISTS "voucherCode" TEXT;
ALTER TABLE "Sale" ADD COLUMN IF NOT EXISTS "subtotalAmount" DECIMAL(18,2) NOT NULL DEFAULT 0;
ALTER TABLE "Sale" ADD COLUMN IF NOT EXISTS "discountAmount" DECIMAL(18,2) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS "Sale_customerId_idx" ON "Sale"("customerId");
CREATE INDEX IF NOT EXISTS "Sale_promotionId_idx" ON "Sale"("promotionId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Sale_customerId_fkey') THEN
    ALTER TABLE "Sale" ADD CONSTRAINT "Sale_customerId_fkey"
      FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Sale_promotionId_fkey') THEN
    ALTER TABLE "Sale" ADD CONSTRAINT "Sale_promotionId_fkey"
      FOREIGN KEY ("promotionId") REFERENCES "Promotion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- Create PayrollSheet and PayrollLine tables
CREATE TABLE IF NOT EXISTS "PayrollSheet" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "month" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finalizedAt" TIMESTAMPTZ(3),
    "createdById" UUID NOT NULL,
    CONSTRAINT "PayrollSheet_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PayrollSheet_code_key" ON "PayrollSheet"("code");
CREATE UNIQUE INDEX IF NOT EXISTS "PayrollSheet_year_month_key" ON "PayrollSheet"("year", "month");
CREATE INDEX IF NOT EXISTS "PayrollSheet_createdById_idx" ON "PayrollSheet"("createdById");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PayrollSheet_createdById_fkey') THEN
    ALTER TABLE "PayrollSheet" ADD CONSTRAINT "PayrollSheet_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "PayrollLine" (
    "id" UUID NOT NULL,
    "sheetId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "workDays" DECIMAL(5,1) NOT NULL DEFAULT 26,
    "baseSalary" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "allowance" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "salesBonus" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "deduction" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "netSalary" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "note" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "PayrollLine_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "PayrollLine_sheetId_employeeId_key" ON "PayrollLine"("sheetId", "employeeId");
CREATE INDEX IF NOT EXISTS "PayrollLine_employeeId_idx" ON "PayrollLine"("employeeId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PayrollLine_sheetId_fkey') THEN
    ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_sheetId_fkey"
      FOREIGN KEY ("sheetId") REFERENCES "PayrollSheet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PayrollLine_employeeId_fkey') THEN
    ALTER TABLE "PayrollLine" ADD CONSTRAINT "PayrollLine_employeeId_fkey"
      FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
