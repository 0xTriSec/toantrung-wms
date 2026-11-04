-- CreateTable: stock_take_notes
CREATE TABLE "stock_take_notes" (
    "id" BIGSERIAL NOT NULL,
    "stock_take_number" VARCHAR(50) NOT NULL,
    "warehouse_id" BIGINT NOT NULL,
    "stock_take_period" VARCHAR(50) NOT NULL,
    "stock_take_date" DATE NOT NULL,
    "stock_taker_id" TEXT NOT NULL,
    "approved_by_id" TEXT,
    "status" VARCHAR(30) NOT NULL DEFAULT 'IN_PROGRESS',
    "approved_at" TIMESTAMP,
    "note" TEXT,

    CONSTRAINT "stock_take_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable: stock_take_details
CREATE TABLE "stock_take_details" (
    "id" BIGSERIAL NOT NULL,
    "stock_take_id" BIGINT NOT NULL,
    "material_code" VARCHAR(50) NOT NULL,
    "batch_id" BIGINT,
    "system_quantity" DECIMAL(18,3) NOT NULL,
    "actual_quantity" DECIMAL(18,3) NOT NULL,
    "discrepancy_quantity" DECIMAL(18,3),
    "is_counted" BOOLEAN NOT NULL DEFAULT true,
    "discrepancy_reason" TEXT,

    CONSTRAINT "stock_take_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable: inventories
CREATE TABLE "inventories" (
    "id" BIGSERIAL NOT NULL,
    "warehouse_id" BIGINT NOT NULL,
    "material_code" VARCHAR(50) NOT NULL,
    "batch_id" BIGINT,
    "opening_stock" DECIMAL(18,3) DEFAULT 0,
    "total_imported" DECIMAL(18,3) DEFAULT 0,
    "total_exported" DECIMAL(18,3) DEFAULT 0,
    "closing_stock" DECIMAL(18,3) DEFAULT 0,
    "updated_at" TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventories_pkey" PRIMARY KEY ("id")
);

-- CreateTable: inventory_transactions
CREATE TABLE "inventory_transactions" (
    "id" BIGSERIAL NOT NULL,
    "receipt_id" BIGINT,
    "issue_id" BIGINT,
    "return_id" BIGINT,
    "transaction_type" VARCHAR(20) NOT NULL,
    "warehouse_id" BIGINT NOT NULL,
    "material_code" VARCHAR(50) NOT NULL,
    "batch_id" BIGINT,
    "project_id" BIGINT,
    "quantity" DECIMAL(18,3) NOT NULL,
    "unit_price" DECIMAL(18,2) DEFAULT 0,
    "total_amount" DECIMAL(18,2) DEFAULT 0,
    "transaction_date" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "performed_by_id" TEXT NOT NULL,

    CONSTRAINT "inventory_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable: project_material_cards
CREATE TABLE "project_material_cards" (
    "id" BIGSERIAL NOT NULL,
    "project_id" BIGINT,
    "material_code" VARCHAR(50) NOT NULL,
    "batch_id" BIGINT,
    "total_issued_quantity" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "total_returned_quantity" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "net_used_quantity" DECIMAL(18,3),

    CONSTRAINT "project_material_cards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stock_take_notes_stock_take_number_key" ON "stock_take_notes"("stock_take_number");

CREATE INDEX "idx_inventories_warehouse" ON "inventories"("warehouse_id");
CREATE INDEX "idx_inventories_material" ON "inventories"("material_code");
CREATE UNIQUE INDEX "uq_inventories" ON "inventories"("warehouse_id", "material_code", "batch_id");

CREATE INDEX "idx_inventory_transactions_filter" ON "inventory_transactions"("material_code", "batch_id", "project_id", "transaction_type", "transaction_date");
CREATE INDEX "idx_inventory_transactions_warehouse" ON "inventory_transactions"("warehouse_id");

-- AddForeignKey
ALTER TABLE "stock_take_notes" ADD CONSTRAINT "stock_take_notes_warehouse_id_fkey"
    FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "stock_take_notes" ADD CONSTRAINT "stock_take_notes_stock_taker_id_fkey"
    FOREIGN KEY ("stock_taker_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "stock_take_notes" ADD CONSTRAINT "stock_take_notes_approved_by_id_fkey"
    FOREIGN KEY ("approved_by_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "stock_take_details" ADD CONSTRAINT "stock_take_details_stock_take_id_fkey"
    FOREIGN KEY ("stock_take_id") REFERENCES "stock_take_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "stock_take_details" ADD CONSTRAINT "stock_take_details_material_code_fkey"
    FOREIGN KEY ("material_code") REFERENCES "wms_materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "stock_take_details" ADD CONSTRAINT "stock_take_details_batch_id_fkey"
    FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "inventories" ADD CONSTRAINT "inventories_warehouse_id_fkey"
    FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "inventories" ADD CONSTRAINT "inventories_material_code_fkey"
    FOREIGN KEY ("material_code") REFERENCES "wms_materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "inventories" ADD CONSTRAINT "inventories_batch_id_fkey"
    FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_receipt_id_fkey"
    FOREIGN KEY ("receipt_id") REFERENCES "goods_receipt_notes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_issue_id_fkey"
    FOREIGN KEY ("issue_id") REFERENCES "goods_issue_notes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_return_id_fkey"
    FOREIGN KEY ("return_id") REFERENCES "material_returns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_warehouse_id_fkey"
    FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_material_code_fkey"
    FOREIGN KEY ("material_code") REFERENCES "wms_materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_batch_id_fkey"
    FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_project_id_fkey"
    FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_performed_by_id_fkey"
    FOREIGN KEY ("performed_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "project_material_cards" ADD CONSTRAINT "project_material_cards_project_id_fkey"
    FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "project_material_cards" ADD CONSTRAINT "project_material_cards_material_code_fkey"
    FOREIGN KEY ("material_code") REFERENCES "wms_materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "project_material_cards" ADD CONSTRAINT "project_material_cards_batch_id_fkey"
    FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
