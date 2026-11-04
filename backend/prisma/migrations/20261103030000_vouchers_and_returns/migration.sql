-- CreateTable: goods_receipt_notes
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

-- CreateTable: goods_receipt_details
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

-- CreateTable: goods_issue_notes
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

-- CreateTable: goods_issue_details
CREATE TABLE "goods_issue_details" (
    "id" BIGSERIAL NOT NULL,
    "issue_id" BIGINT,
    "material_code" VARCHAR(50) NOT NULL,
    "batch_id" BIGINT,
    "quantity" DECIMAL(18,3) NOT NULL,
    "note" TEXT,

    CONSTRAINT "goods_issue_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable: material_returns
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

-- CreateTable: material_return_details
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

-- CreateIndex
CREATE UNIQUE INDEX "goods_receipt_notes_receipt_number_key" ON "goods_receipt_notes"("receipt_number");
CREATE INDEX "idx_goods_receipt_warehouse" ON "goods_receipt_notes"("warehouse_id");
CREATE INDEX "idx_goods_receipt_supplier" ON "goods_receipt_notes"("supplier_id");
CREATE INDEX "idx_goods_receipt_creator" ON "goods_receipt_notes"("created_by_id");

CREATE INDEX "idx_receipt_details_receipt" ON "goods_receipt_details"("receipt_id");
CREATE INDEX "idx_receipt_details_material" ON "goods_receipt_details"("material_code");

CREATE UNIQUE INDEX "goods_issue_notes_issue_number_key" ON "goods_issue_notes"("issue_number");
CREATE INDEX "idx_goods_issue_warehouse" ON "goods_issue_notes"("warehouse_id");
CREATE INDEX "idx_goods_issue_project" ON "goods_issue_notes"("project_id");
CREATE INDEX "idx_goods_issue_creator" ON "goods_issue_notes"("created_by_id");

CREATE INDEX "idx_issue_details_issue" ON "goods_issue_details"("issue_id");
CREATE INDEX "idx_issue_details_material" ON "goods_issue_details"("material_code");

CREATE UNIQUE INDEX "material_returns_return_number_key" ON "material_returns"("return_number");

-- AddForeignKey
ALTER TABLE "goods_receipt_notes" ADD CONSTRAINT "goods_receipt_notes_warehouse_id_fkey"
    FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "goods_receipt_notes" ADD CONSTRAINT "goods_receipt_notes_supplier_id_fkey"
    FOREIGN KEY ("supplier_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "goods_receipt_notes" ADD CONSTRAINT "goods_receipt_notes_created_by_id_fkey"
    FOREIGN KEY ("created_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "goods_receipt_notes" ADD CONSTRAINT "goods_receipt_notes_approved_by_id_fkey"
    FOREIGN KEY ("approved_by_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "goods_receipt_details" ADD CONSTRAINT "goods_receipt_details_receipt_id_fkey"
    FOREIGN KEY ("receipt_id") REFERENCES "goods_receipt_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "goods_receipt_details" ADD CONSTRAINT "goods_receipt_details_material_code_fkey"
    FOREIGN KEY ("material_code") REFERENCES "wms_materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "goods_receipt_details" ADD CONSTRAINT "goods_receipt_details_batch_id_fkey"
    FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "goods_issue_notes" ADD CONSTRAINT "goods_issue_notes_warehouse_id_fkey"
    FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "goods_issue_notes" ADD CONSTRAINT "goods_issue_notes_project_id_fkey"
    FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "goods_issue_notes" ADD CONSTRAINT "goods_issue_notes_created_by_id_fkey"
    FOREIGN KEY ("created_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "goods_issue_notes" ADD CONSTRAINT "goods_issue_notes_approved_by_id_fkey"
    FOREIGN KEY ("approved_by_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "goods_issue_details" ADD CONSTRAINT "goods_issue_details_issue_id_fkey"
    FOREIGN KEY ("issue_id") REFERENCES "goods_issue_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "goods_issue_details" ADD CONSTRAINT "goods_issue_details_material_code_fkey"
    FOREIGN KEY ("material_code") REFERENCES "wms_materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "goods_issue_details" ADD CONSTRAINT "goods_issue_details_batch_id_fkey"
    FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "material_returns" ADD CONSTRAINT "material_returns_project_id_fkey"
    FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "material_returns" ADD CONSTRAINT "material_returns_return_warehouse_id_fkey"
    FOREIGN KEY ("return_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "material_returns" ADD CONSTRAINT "material_returns_returned_by_id_fkey"
    FOREIGN KEY ("returned_by_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "material_return_details" ADD CONSTRAINT "material_return_details_return_id_fkey"
    FOREIGN KEY ("return_id") REFERENCES "material_returns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "material_return_details" ADD CONSTRAINT "material_return_details_material_code_fkey"
    FOREIGN KEY ("material_code") REFERENCES "wms_materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "material_return_details" ADD CONSTRAINT "material_return_details_batch_id_fkey"
    FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
