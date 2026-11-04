-- RenameIndex & CreateIndex trên accounts, AddForeignKey trên auth_events
ALTER INDEX "accounts_role_id_idx" RENAME TO "idx_accounts_role_id";
CREATE INDEX "idx_accounts_partner_id" ON "accounts"("partner_id");

ALTER TABLE "auth_events" ADD CONSTRAINT "auth_events_account_id_fkey"
    FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable: partners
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

-- CreateTable: wms_materials (model Materials)
CREATE TABLE "wms_materials" (
    "id" BIGSERIAL NOT NULL,
    "material_code" VARCHAR(50) NOT NULL,
    "material_name" VARCHAR(255) NOT NULL,
    "category" VARCHAR(100) NOT NULL,
    "unit_of_measure" VARCHAR(50) NOT NULL,
    "min_stock_threshold" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "status" BOOLEAN DEFAULT true,

    CONSTRAINT "wms_materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable: projects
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

-- CreateTable: warehouses
CREATE TABLE "warehouses" (
    "id" BIGSERIAL NOT NULL,
    "warehouse_code" VARCHAR(50) NOT NULL,
    "warehouse_name" VARCHAR(100) NOT NULL,
    "warehouse_type" VARCHAR(50) NOT NULL,

    CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);

-- CreateTable: batches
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

-- CreateIndex
CREATE UNIQUE INDEX "wms_materials_material_code_key" ON "wms_materials"("material_code");
CREATE UNIQUE INDEX "projects_project_code_key" ON "projects"("project_code");
CREATE UNIQUE INDEX "warehouses_warehouse_code_key" ON "warehouses"("warehouse_code");
CREATE INDEX "idx_batches_material_code" ON "batches"("material_code");
CREATE INDEX "idx_batches_supplier_id" ON "batches"("supplier_id");

-- AddForeignKey
ALTER TABLE "batches" ADD CONSTRAINT "batches_material_code_fkey"
    FOREIGN KEY ("material_code") REFERENCES "wms_materials"("material_code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "batches" ADD CONSTRAINT "batches_supplier_id_fkey"
    FOREIGN KEY ("supplier_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
