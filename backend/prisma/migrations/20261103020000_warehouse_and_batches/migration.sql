-- AlterTable: bổ sung các cột nghiệp vụ kho vào bảng Master Data có sẵn của develop
ALTER TABLE "materials" ADD COLUMN "min_stock_threshold" DECIMAL(18,3) NOT NULL DEFAULT 0;

ALTER TABLE "project_sites"
    ADD COLUMN "contract_number" VARCHAR(100),
    ADD COLUMN "is_internal" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "status" VARCHAR(50) DEFAULT 'IN_PROGRESS';

-- CreateIndex trên accounts, AddForeignKey trên auth_events
CREATE INDEX "idx_accounts_partner_id" ON "accounts"("partner_id");

ALTER TABLE "auth_events" ADD CONSTRAINT "auth_events_account_id_fkey"
    FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable: warehouses
CREATE TABLE "warehouses" (
    "id" TEXT NOT NULL,
    "warehouse_code" VARCHAR(50) NOT NULL,
    "warehouse_name" VARCHAR(100) NOT NULL,
    "warehouse_type" VARCHAR(50) NOT NULL,

    CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);

-- CreateTable: batches
CREATE TABLE "batches" (
    "id" TEXT NOT NULL,
    "batch_code" VARCHAR(100),
    "material_code" VARCHAR(50) NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "manufacture_date" DATE,
    "first_imported_date" DATE,
    "note" TEXT,

    CONSTRAINT "batches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "warehouses_warehouse_code_key" ON "warehouses"("warehouse_code");
CREATE INDEX "idx_batches_material_code" ON "batches"("material_code");
CREATE INDEX "idx_batches_supplier_id" ON "batches"("supplier_id");

-- AddForeignKey
ALTER TABLE "batches" ADD CONSTRAINT "batches_material_code_fkey"
    FOREIGN KEY ("material_code") REFERENCES "materials"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "batches" ADD CONSTRAINT "batches_supplier_id_fkey"
    FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
