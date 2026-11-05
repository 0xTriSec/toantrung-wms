-- Preserve old transactions and add a stable source/line idempotency key.
ALTER TABLE "inventory_transactions"
  ADD COLUMN "source_type" VARCHAR(30),
  ADD COLUMN "source_id" VARCHAR(100),
  ADD COLUMN "source_line_key" VARCHAR(100);

UPDATE "inventory_transactions"
SET "source_type" = CASE
      WHEN "receipt_id" IS NOT NULL THEN 'GOODS_RECEIPT'
      WHEN "issue_id" IS NOT NULL THEN 'GOODS_ISSUE'
      WHEN "return_id" IS NOT NULL THEN 'MATERIAL_RETURN'
      ELSE 'LEGACY'
    END,
    "source_id" = COALESCE("receipt_id", "issue_id", "return_id", "id"),
    "source_line_key" = 'legacy:' || md5("id");

ALTER TABLE "inventory_transactions"
  ALTER COLUMN "source_type" SET NOT NULL,
  ALTER COLUMN "source_id" SET NOT NULL,
  ALTER COLUMN "source_line_key" SET NOT NULL;

CREATE UNIQUE INDEX "uq_inventory_transactions_source_line"
  ON "inventory_transactions"("source_type", "source_id", "source_line_key");

-- Normalize NULL batch IDs to an explicit key so unbatched stock is unique too.
ALTER TABLE "inventories" ADD COLUMN "batch_key" VARCHAR(100);
UPDATE "inventories" SET "batch_key" = COALESCE("batch_id", '');

-- Existing PostgreSQL UNIQUE indexes permit duplicate NULL batch IDs. Consolidate
-- those balances by inventory dimension before enforcing the normalized key.
WITH ranked AS (
  SELECT "id",
         ROW_NUMBER() OVER (PARTITION BY "warehouse_id", "material_code", "batch_key" ORDER BY "id") AS row_number,
         SUM(COALESCE("opening_stock", 0)) OVER (PARTITION BY "warehouse_id", "material_code", "batch_key") AS opening_stock,
         SUM(COALESCE("total_imported", 0)) OVER (PARTITION BY "warehouse_id", "material_code", "batch_key") AS total_imported,
         SUM(COALESCE("total_exported", 0)) OVER (PARTITION BY "warehouse_id", "material_code", "batch_key") AS total_exported,
         SUM(COALESCE("closing_stock", 0)) OVER (PARTITION BY "warehouse_id", "material_code", "batch_key") AS closing_stock,
         MAX("updated_at") OVER (PARTITION BY "warehouse_id", "material_code", "batch_key") AS updated_at
  FROM "inventories"
)
UPDATE "inventories" AS inventory
SET "opening_stock" = ranked.opening_stock,
    "total_imported" = ranked.total_imported,
    "total_exported" = ranked.total_exported,
    "closing_stock" = ranked.closing_stock,
    "updated_at" = ranked.updated_at
FROM ranked
WHERE inventory."id" = ranked."id" AND ranked.row_number = 1;

WITH ranked AS (
  SELECT "id",
         ROW_NUMBER() OVER (PARTITION BY "warehouse_id", "material_code", "batch_key" ORDER BY "id") AS row_number
  FROM "inventories"
)
DELETE FROM "inventories" AS inventory
USING ranked
WHERE inventory."id" = ranked."id" AND ranked.row_number > 1;

ALTER TABLE "inventories"
  ALTER COLUMN "batch_key" SET NOT NULL,
  ADD CONSTRAINT "inventories_batch_key_matches_batch_id"
    CHECK ("batch_key" = COALESCE("batch_id", ''));

DROP INDEX "uq_inventories";
CREATE UNIQUE INDEX "uq_inventories"
  ON "inventories"("warehouse_id", "material_code", "batch_key");
