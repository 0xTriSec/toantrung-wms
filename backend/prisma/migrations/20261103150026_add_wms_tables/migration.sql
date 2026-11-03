-- CreateTable
CREATE TABLE "partners" (
    "id" BIGSERIAL NOT NULL,
    "partner_name" VARCHAR(255) NOT NULL,
    "partner_type" VARCHAR(50) NOT NULL,
    "phone_number" VARCHAR(20),
    "email" VARCHAR(100),
    "address" VARCHAR(255),
    "status" BOOLEAN DEFAULT true,

    CONSTRAINT "partners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "materials" (
    "id" BIGSERIAL NOT NULL,
    "material_code" VARCHAR(50) NOT NULL,
    "material_name" VARCHAR(255) NOT NULL,
    "category" VARCHAR(100) NOT NULL,
    "unit_of_measure" VARCHAR(50) NOT NULL,
    "min_stock_threshold" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "status" BOOLEAN DEFAULT true,

    CONSTRAINT "materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "batches" (
    "id" BIGSERIAL NOT NULL,
    "batch_code" VARCHAR(100),
    "material_code" VARCHAR(50) NOT NULL,
    "supplier_id" BIGINT NOT NULL,
    "manufacture_date" DATE,
    "first_imported_date" DATE,
    "note" TEXT,

    CONSTRAINT "batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" BIGSERIAL NOT NULL,
    "project_code" VARCHAR(50),
    "project_name" VARCHAR(255) NOT NULL,
    "contract_number" VARCHAR(100),
    "is_internal" BOOLEAN NOT NULL DEFAULT false,
    "status" VARCHAR(50) DEFAULT 'IN_PROGRESS',
    "note" TEXT,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouses" (
    "id" BIGSERIAL NOT NULL,
    "warehouse_code" VARCHAR(50) NOT NULL,
    "warehouse_name" VARCHAR(100) NOT NULL,
    "warehouse_type" VARCHAR(50) NOT NULL,

    CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_receipt_notes" (
    "id" BIGSERIAL NOT NULL,
    "receipt_number" VARCHAR(50),
    "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "warehouse_id" BIGINT NOT NULL,
    "supplier_id" BIGINT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "approved_by_id" TEXT,
    "approved_at" TIMESTAMP,
    "status" VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    "total_amount" DECIMAL(18,2) DEFAULT 0,
    "cancel_reason" TEXT,
    "file_import_name" VARCHAR(255),

    CONSTRAINT "goods_receipt_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_receipt_details" (
    "id" BIGSERIAL NOT NULL,
    "receipt_id" BIGINT NOT NULL,
    "material_code" VARCHAR(50) NOT NULL,
    "batch_id" BIGINT,
    "quantity" DECIMAL(18,3) NOT NULL,
    "unit_price" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "return_reason" TEXT,
    "note" TEXT,

    CONSTRAINT "goods_receipt_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_issue_notes" (
    "id" BIGSERIAL NOT NULL,
    "issue_number" VARCHAR(50),
    "created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "warehouse_id" BIGINT NOT NULL,
    "project_id" BIGINT,
    "is_internal" BOOLEAN NOT NULL DEFAULT false,
    "internal_issue_reason" TEXT,
    "created_by_id" TEXT NOT NULL,
    "approved_by_id" TEXT,
    "approved_at" TIMESTAMP,
    "status" VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    "cancel_reason" TEXT,
    "file_import_name" VARCHAR(255),

    CONSTRAINT "goods_issue_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_issue_details" (
    "id" BIGSERIAL NOT NULL,
    "issue_id" BIGINT,
    "material_code" VARCHAR(50) NOT NULL,
    "batch_id" BIGINT,
    "quantity" DECIMAL(18,3) NOT NULL,
    "note" TEXT,

    CONSTRAINT "goods_issue_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_returns" (
    "id" BIGSERIAL NOT NULL,
    "return_number" VARCHAR(50),
    "project_id" BIGINT,
    "return_warehouse_id" BIGINT NOT NULL,
    "return_date" DATE NOT NULL,
    "returned_by_id" TEXT NOT NULL,
    "status" VARCHAR(50) DEFAULT 'PENDING_PROCESSING',
    "note" TEXT,

    CONSTRAINT "material_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_return_details" (
    "id" BIGSERIAL NOT NULL,
    "return_id" BIGINT NOT NULL,
    "material_code" VARCHAR(50) NOT NULL,
    "batch_id" BIGINT,
    "reconciliation_quantity" DECIMAL(18,3) NOT NULL,
    "material_condition" VARCHAR(50) NOT NULL,
    "note" TEXT,

    CONSTRAINT "material_return_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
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

-- CreateTable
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

-- CreateTable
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

-- CreateTable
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

-- CreateTable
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
CREATE UNIQUE INDEX "materials_material_code_key" ON "materials"("material_code");

-- CreateIndex
CREATE INDEX "idx_batches_material_code" ON "batches"("material_code");

-- CreateIndex
CREATE INDEX "idx_batches_supplier_id" ON "batches"("supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_project_code_key" ON "projects"("project_code");

-- CreateIndex
CREATE UNIQUE INDEX "warehouses_warehouse_code_key" ON "warehouses"("warehouse_code");

-- CreateIndex
CREATE UNIQUE INDEX "goods_receipt_notes_receipt_number_key" ON "goods_receipt_notes"("receipt_number");

-- CreateIndex
CREATE INDEX "idx_goods_receipt_warehouse" ON "goods_receipt_notes"("warehouse_id");

-- CreateIndex
CREATE INDEX "idx_goods_receipt_supplier" ON "goods_receipt_notes"("supplier_id");

-- CreateIndex
CREATE INDEX "idx_goods_receipt_creator" ON "goods_receipt_notes"("created_by_id");

-- CreateIndex
CREATE INDEX "idx_receipt_details_receipt" ON "goods_receipt_details"("receipt_id");

-- CreateIndex
CREATE INDEX "idx_receipt_details_material" ON "goods_receipt_details"("material_code");

-- CreateIndex
CREATE UNIQUE INDEX "goods_issue_notes_issue_number_key" ON "goods_issue_notes"("issue_number");

-- CreateIndex
CREATE INDEX "idx_goods_issue_warehouse" ON "goods_issue_notes"("warehouse_id");

-- CreateIndex
CREATE INDEX "idx_goods_issue_project" ON "goods_issue_notes"("project_id");

-- CreateIndex
CREATE INDEX "idx_goods_issue_creator" ON "goods_issue_notes"("created_by_id");

-- CreateIndex
CREATE INDEX "idx_issue_details_issue" ON "goods_issue_details"("issue_id");

-- CreateIndex
CREATE INDEX "idx_issue_details_material" ON "goods_issue_details"("material_code");

-- CreateIndex
CREATE UNIQUE INDEX "material_returns_return_number_key" ON "material_returns"("return_number");

-- CreateIndex
CREATE UNIQUE INDEX "stock_take_notes_stock_take_number_key" ON "stock_take_notes"("stock_take_number");

-- CreateIndex
CREATE INDEX "idx_inventories_warehouse" ON "inventories"("warehouse_id");

-- CreateIndex
CREATE INDEX "idx_inventories_material" ON "inventories"("material_code");

-- CreateIndex
CREATE UNIQUE INDEX "uq_inventories" ON "inventories"("warehouse_id", "material_code", "batch_id");

-- CreateIndex
CREATE INDEX "idx_inventory_transactions_filter" ON "inventory_transactions"("material_code", "batch_id", "project_id", "transaction_type", "transaction_date");

-- CreateIndex
CREATE INDEX "idx_inventory_transactions_warehouse" ON "inventory_transactions"("warehouse_id");

-- CreateIndex
CREATE INDEX "idx_accounts_partner_id" ON "accounts"("partner_id");

-- AddForeignKey
ALTER TABLE "auth_events" ADD CONSTRAINT "auth_events_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batches" ADD CONSTRAINT "batches_material_code_fkey" FOREIGN KEY ("material_code") REFERENCES "materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batches" ADD CONSTRAINT "batches_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_notes" ADD CONSTRAINT "goods_receipt_notes_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_notes" ADD CONSTRAINT "goods_receipt_notes_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_notes" ADD CONSTRAINT "goods_receipt_notes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_notes" ADD CONSTRAINT "goods_receipt_notes_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_details" ADD CONSTRAINT "goods_receipt_details_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "goods_receipt_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_details" ADD CONSTRAINT "goods_receipt_details_material_code_fkey" FOREIGN KEY ("material_code") REFERENCES "materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_details" ADD CONSTRAINT "goods_receipt_details_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_issue_notes" ADD CONSTRAINT "goods_issue_notes_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_issue_notes" ADD CONSTRAINT "goods_issue_notes_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_issue_notes" ADD CONSTRAINT "goods_issue_notes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_issue_notes" ADD CONSTRAINT "goods_issue_notes_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_issue_details" ADD CONSTRAINT "goods_issue_details_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "goods_issue_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_issue_details" ADD CONSTRAINT "goods_issue_details_material_code_fkey" FOREIGN KEY ("material_code") REFERENCES "materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_issue_details" ADD CONSTRAINT "goods_issue_details_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_returns" ADD CONSTRAINT "material_returns_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_returns" ADD CONSTRAINT "material_returns_return_warehouse_id_fkey" FOREIGN KEY ("return_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_returns" ADD CONSTRAINT "material_returns_returned_by_id_fkey" FOREIGN KEY ("returned_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_return_details" ADD CONSTRAINT "material_return_details_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "material_returns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_return_details" ADD CONSTRAINT "material_return_details_material_code_fkey" FOREIGN KEY ("material_code") REFERENCES "materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_return_details" ADD CONSTRAINT "material_return_details_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_take_notes" ADD CONSTRAINT "stock_take_notes_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_take_notes" ADD CONSTRAINT "stock_take_notes_stock_taker_id_fkey" FOREIGN KEY ("stock_taker_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_take_notes" ADD CONSTRAINT "stock_take_notes_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_take_details" ADD CONSTRAINT "stock_take_details_stock_take_id_fkey" FOREIGN KEY ("stock_take_id") REFERENCES "stock_take_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_take_details" ADD CONSTRAINT "stock_take_details_material_code_fkey" FOREIGN KEY ("material_code") REFERENCES "materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_take_details" ADD CONSTRAINT "stock_take_details_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventories" ADD CONSTRAINT "inventories_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventories" ADD CONSTRAINT "inventories_material_code_fkey" FOREIGN KEY ("material_code") REFERENCES "materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventories" ADD CONSTRAINT "inventories_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "goods_receipt_notes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "goods_issue_notes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "material_returns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_material_code_fkey" FOREIGN KEY ("material_code") REFERENCES "materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_performed_by_id_fkey" FOREIGN KEY ("performed_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_material_cards" ADD CONSTRAINT "project_material_cards_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_material_cards" ADD CONSTRAINT "project_material_cards_material_code_fkey" FOREIGN KEY ("material_code") REFERENCES "materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_material_cards" ADD CONSTRAINT "project_material_cards_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "accounts_role_id_idx" RENAME TO "idx_accounts_role_id";
