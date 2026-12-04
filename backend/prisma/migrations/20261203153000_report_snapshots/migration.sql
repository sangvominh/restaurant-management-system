-- CreateTable
CREATE TABLE "ReportSnapshot" (
    "id" TEXT NOT NULL,
    "reportType" TEXT NOT NULL,
    "filterKey" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT,

    CONSTRAINT "ReportSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReportSnapshot_reportType_generatedAt_idx" ON "ReportSnapshot"("reportType", "generatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReportSnapshot_reportType_filterKey_key" ON "ReportSnapshot"("reportType", "filterKey");
