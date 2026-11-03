-- Master Data baseline. No destructive changes to existing Authentication tables.
CREATE TABLE "materials" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "category" VARCHAR(100) NOT NULL,
    "unit" VARCHAR(50) NOT NULL,
    "description" VARCHAR(1000),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "materials_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "materials_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9._/-]*$'),
    CONSTRAINT "materials_required_text" CHECK (length(btrim("name")) > 0 AND length(btrim("category")) > 0 AND length(btrim("unit")) > 0)
);

CREATE TABLE "suppliers" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "tax_code" VARCHAR(50),
    "address" VARCHAR(500),
    "contact_name" VARCHAR(100),
    "phone" VARCHAR(30),
    "email" VARCHAR(254),
    "description" VARCHAR(1000),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "suppliers_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9._/-]*$'),
    CONSTRAINT "suppliers_required_text" CHECK (length(btrim("name")) > 0)
);

CREATE TABLE "project_sites" (
    "id" TEXT NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "address" VARCHAR(500),
    "description" VARCHAR(1000),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "project_sites_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "project_sites_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9._/-]*$'),
    CONSTRAINT "project_sites_required_text" CHECK (length(btrim("name")) > 0)
);

CREATE UNIQUE INDEX "materials_code_key" ON "materials"("code");
CREATE INDEX "materials_is_active_code_idx" ON "materials"("is_active", "code");
CREATE INDEX "materials_category_idx" ON "materials"("category");
CREATE UNIQUE INDEX "suppliers_code_key" ON "suppliers"("code");
CREATE INDEX "suppliers_is_active_code_idx" ON "suppliers"("is_active", "code");
CREATE UNIQUE INDEX "project_sites_code_key" ON "project_sites"("code");
CREATE INDEX "project_sites_is_active_code_idx" ON "project_sites"("is_active", "code");
