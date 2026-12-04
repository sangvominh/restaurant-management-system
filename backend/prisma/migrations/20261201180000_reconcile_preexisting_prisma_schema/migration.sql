-- DropIndex
DROP INDEX "ReplenishmentRequest_productionOrderId_key";

-- AlterTable
ALTER TABLE "MaterialIssue" ADD COLUMN     "reviewNote" TEXT;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "description" TEXT,
ADD COLUMN     "imageUrl" TEXT,
ADD COLUMN     "supplyType" TEXT NOT NULL DEFAULT 'PRODUCED';

-- AlterTable
ALTER TABLE "ProductMovement" ADD COLUMN     "dispatchLineId" UUID,
ADD COLUMN     "lotDisposalId" UUID,
ADD COLUMN     "receiptLineId" UUID,
ADD COLUMN     "storeAdjustmentId" UUID;

-- CreateTable
CREATE TABLE "RoleTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "workspace" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "permissions" TEXT[],
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RoleTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerOrder" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "customerName" TEXT,
    "customerPhone" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "rejectReason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMPTZ(3),
    "tableId" UUID,
    "customerId" UUID,
    "saleId" UUID,
    "reviewedById" UUID,

    CONSTRAINT "CustomerOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerOrderLine" (
    "id" UUID NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "unitPrice" DECIMAL(18,2) NOT NULL,
    "productName" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "orderId" UUID NOT NULL,
    "productId" UUID NOT NULL,

    CONSTRAINT "CustomerOrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductLot" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "manufacturedAt" DATE NOT NULL,
    "expiryDate" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "runId" UUID,
    "receiptLineId" UUID,

    CONSTRAINT "ProductLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductReceipt" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "note" TEXT,
    "supplierId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "postedById" UUID,
    "postedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ProductReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductReceiptLine" (
    "id" UUID NOT NULL,
    "receiptId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "lotCode" TEXT NOT NULL,
    "manufacturedAt" DATE NOT NULL,
    "expiryDate" DATE NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "unitPrice" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "ProductReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreDispatchLot" (
    "id" UUID NOT NULL,
    "dispatchLineId" UUID NOT NULL,
    "lotId" UUID NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,

    CONSTRAINT "StoreDispatchLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductLotDisposal" (
    "id" UUID NOT NULL,
    "lotId" UUID NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "reason" TEXT NOT NULL,
    "postedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" UUID NOT NULL,

    CONSTRAINT "ProductLotDisposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductLotMovement" (
    "id" UUID NOT NULL,
    "lotId" UUID NOT NULL,
    "location" TEXT NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "postedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "runId" UUID,
    "receiptLineId" UUID,
    "dispatchLineId" UUID,
    "saleLineId" UUID,
    "adjustmentId" UUID,
    "disposalId" UUID,

    CONSTRAINT "ProductLotMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreDispatch" (
    "id" UUID NOT NULL,
    "requestedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" TIMESTAMPTZ(3),
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reason" TEXT NOT NULL,
    "requestedById" UUID NOT NULL,
    "reviewedById" UUID,

    CONSTRAINT "StoreDispatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreDispatchLine" (
    "id" UUID NOT NULL,
    "dispatchId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,

    CONSTRAINT "StoreDispatchLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreAdjustment" (
    "lotId" UUID,
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "kind" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requestedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" TIMESTAMPTZ(3),
    "requestedById" UUID NOT NULL,
    "reviewedById" UUID,

    CONSTRAINT "StoreAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreMovement" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "movementType" TEXT NOT NULL,
    "postedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dispatchLineId" UUID,
    "saleLineId" UUID,
    "adjustmentId" UUID,

    CONSTRAINT "StoreMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CustomerOrder_code_key" ON "CustomerOrder"("code");

-- CreateIndex
CREATE INDEX "CustomerOrder_status_createdAt_idx" ON "CustomerOrder"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CustomerOrder_tableId_idx" ON "CustomerOrder"("tableId");

-- CreateIndex
CREATE INDEX "CustomerOrder_customerId_idx" ON "CustomerOrder"("customerId");

-- CreateIndex
CREATE INDEX "CustomerOrder_saleId_idx" ON "CustomerOrder"("saleId");

-- CreateIndex
CREATE INDEX "CustomerOrderLine_orderId_idx" ON "CustomerOrderLine"("orderId");

-- CreateIndex
CREATE INDEX "CustomerOrderLine_productId_idx" ON "CustomerOrderLine"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductLot_runId_key" ON "ProductLot"("runId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductLot_receiptLineId_key" ON "ProductLot"("receiptLineId");

-- CreateIndex
CREATE INDEX "ProductLot_productId_expiryDate_idx" ON "ProductLot"("productId", "expiryDate");

-- CreateIndex
CREATE UNIQUE INDEX "ProductLot_productId_code_key" ON "ProductLot"("productId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "ProductReceipt_code_key" ON "ProductReceipt"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ProductReceiptLine_receiptId_productId_lotCode_key" ON "ProductReceiptLine"("receiptId", "productId", "lotCode");

-- CreateIndex
CREATE UNIQUE INDEX "StoreDispatchLot_dispatchLineId_lotId_key" ON "StoreDispatchLot"("dispatchLineId", "lotId");

-- CreateIndex
CREATE INDEX "ProductLotMovement_lotId_location_idx" ON "ProductLotMovement"("lotId", "location");

-- CreateIndex
CREATE UNIQUE INDEX "ProductLotMovement_dispatchLineId_lotId_location_key" ON "ProductLotMovement"("dispatchLineId", "lotId", "location");

-- CreateIndex
CREATE UNIQUE INDEX "ProductLotMovement_saleLineId_lotId_location_key" ON "ProductLotMovement"("saleLineId", "lotId", "location");

-- CreateIndex
CREATE UNIQUE INDEX "ProductLotMovement_adjustmentId_lotId_location_key" ON "ProductLotMovement"("adjustmentId", "lotId", "location");

-- CreateIndex
CREATE UNIQUE INDEX "ProductLotMovement_runId_lotId_location_key" ON "ProductLotMovement"("runId", "lotId", "location");

-- CreateIndex
CREATE UNIQUE INDEX "ProductLotMovement_receiptLineId_lotId_location_key" ON "ProductLotMovement"("receiptLineId", "lotId", "location");

-- CreateIndex
CREATE UNIQUE INDEX "ProductLotMovement_disposalId_lotId_location_key" ON "ProductLotMovement"("disposalId", "lotId", "location");

-- CreateIndex
CREATE UNIQUE INDEX "StoreDispatchLine_dispatchId_productId_key" ON "StoreDispatchLine"("dispatchId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "StoreMovement_dispatchLineId_key" ON "StoreMovement"("dispatchLineId");

-- CreateIndex
CREATE UNIQUE INDEX "StoreMovement_saleLineId_key" ON "StoreMovement"("saleLineId");

-- CreateIndex
CREATE UNIQUE INDEX "StoreMovement_adjustmentId_key" ON "StoreMovement"("adjustmentId");

-- CreateIndex
CREATE INDEX "StoreMovement_productId_postedAt_idx" ON "StoreMovement"("productId", "postedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProductMovement_receiptLineId_key" ON "ProductMovement"("receiptLineId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductMovement_lotDisposalId_key" ON "ProductMovement"("lotDisposalId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductMovement_dispatchLineId_key" ON "ProductMovement"("dispatchLineId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductMovement_storeAdjustmentId_key" ON "ProductMovement"("storeAdjustmentId");

-- CreateIndex
CREATE INDEX "ReplenishmentRequest_productionOrderId_idx" ON "ReplenishmentRequest"("productionOrderId");

-- AddForeignKey
ALTER TABLE "CustomerOrder" ADD CONSTRAINT "CustomerOrder_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "DiningTable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerOrder" ADD CONSTRAINT "CustomerOrder_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerOrder" ADD CONSTRAINT "CustomerOrder_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerOrder" ADD CONSTRAINT "CustomerOrder_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerOrderLine" ADD CONSTRAINT "CustomerOrderLine_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "CustomerOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomerOrderLine" ADD CONSTRAINT "CustomerOrderLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductLot" ADD CONSTRAINT "ProductLot_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductLot" ADD CONSTRAINT "ProductLot_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ProductionRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductLot" ADD CONSTRAINT "ProductLot_receiptLineId_fkey" FOREIGN KEY ("receiptLineId") REFERENCES "ProductReceiptLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductReceipt" ADD CONSTRAINT "ProductReceipt_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductReceipt" ADD CONSTRAINT "ProductReceipt_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductReceipt" ADD CONSTRAINT "ProductReceipt_postedById_fkey" FOREIGN KEY ("postedById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductReceiptLine" ADD CONSTRAINT "ProductReceiptLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "ProductReceipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductReceiptLine" ADD CONSTRAINT "ProductReceiptLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreDispatchLot" ADD CONSTRAINT "StoreDispatchLot_dispatchLineId_fkey" FOREIGN KEY ("dispatchLineId") REFERENCES "StoreDispatchLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreDispatchLot" ADD CONSTRAINT "StoreDispatchLot_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "ProductLot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductLotDisposal" ADD CONSTRAINT "ProductLotDisposal_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "ProductLot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductLotDisposal" ADD CONSTRAINT "ProductLotDisposal_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductLotMovement" ADD CONSTRAINT "ProductLotMovement_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "ProductLot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductLotMovement" ADD CONSTRAINT "ProductLotMovement_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ProductionRun"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductLotMovement" ADD CONSTRAINT "ProductLotMovement_receiptLineId_fkey" FOREIGN KEY ("receiptLineId") REFERENCES "ProductReceiptLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductLotMovement" ADD CONSTRAINT "ProductLotMovement_dispatchLineId_fkey" FOREIGN KEY ("dispatchLineId") REFERENCES "StoreDispatchLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductLotMovement" ADD CONSTRAINT "ProductLotMovement_saleLineId_fkey" FOREIGN KEY ("saleLineId") REFERENCES "SaleLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductLotMovement" ADD CONSTRAINT "ProductLotMovement_adjustmentId_fkey" FOREIGN KEY ("adjustmentId") REFERENCES "StoreAdjustment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductLotMovement" ADD CONSTRAINT "ProductLotMovement_disposalId_fkey" FOREIGN KEY ("disposalId") REFERENCES "ProductLotDisposal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductMovement" ADD CONSTRAINT "ProductMovement_receiptLineId_fkey" FOREIGN KEY ("receiptLineId") REFERENCES "ProductReceiptLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductMovement" ADD CONSTRAINT "ProductMovement_lotDisposalId_fkey" FOREIGN KEY ("lotDisposalId") REFERENCES "ProductLotDisposal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductMovement" ADD CONSTRAINT "ProductMovement_dispatchLineId_fkey" FOREIGN KEY ("dispatchLineId") REFERENCES "StoreDispatchLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductMovement" ADD CONSTRAINT "ProductMovement_storeAdjustmentId_fkey" FOREIGN KEY ("storeAdjustmentId") REFERENCES "StoreAdjustment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreDispatch" ADD CONSTRAINT "StoreDispatch_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreDispatch" ADD CONSTRAINT "StoreDispatch_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreDispatchLine" ADD CONSTRAINT "StoreDispatchLine_dispatchId_fkey" FOREIGN KEY ("dispatchId") REFERENCES "StoreDispatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreDispatchLine" ADD CONSTRAINT "StoreDispatchLine_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreAdjustment" ADD CONSTRAINT "StoreAdjustment_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "ProductLot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreAdjustment" ADD CONSTRAINT "StoreAdjustment_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreAdjustment" ADD CONSTRAINT "StoreAdjustment_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreAdjustment" ADD CONSTRAINT "StoreAdjustment_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreMovement" ADD CONSTRAINT "StoreMovement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreMovement" ADD CONSTRAINT "StoreMovement_dispatchLineId_fkey" FOREIGN KEY ("dispatchLineId") REFERENCES "StoreDispatchLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreMovement" ADD CONSTRAINT "StoreMovement_saleLineId_fkey" FOREIGN KEY ("saleLineId") REFERENCES "SaleLine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreMovement" ADD CONSTRAINT "StoreMovement_adjustmentId_fkey" FOREIGN KEY ("adjustmentId") REFERENCES "StoreAdjustment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
