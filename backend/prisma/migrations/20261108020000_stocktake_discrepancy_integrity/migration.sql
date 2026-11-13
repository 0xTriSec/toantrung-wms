BEGIN;
ALTER TABLE "stock_take_details" ADD COLUMN "counted_by_id" TEXT,
 ADD COLUMN "counted_at" TIMESTAMP;
ALTER TABLE "stock_take_details" ADD CONSTRAINT "stock_take_details_counted_by_id_fkey"
 FOREIGN KEY ("counted_by_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
UPDATE "stock_take_details" SET "discrepancy_quantity" =
 CASE WHEN "is_counted" THEN "actual_quantity" - "system_quantity" ELSE NULL END;
ALTER TABLE "stock_take_details" ADD CONSTRAINT "stock_take_discrepancy_matches_count"
 CHECK (("is_counted" AND "discrepancy_quantity" IS NOT NULL
 AND "discrepancy_quantity" = "actual_quantity" - "system_quantity")
 OR (NOT "is_counted" AND "discrepancy_quantity" IS NULL));
COMMIT;
