-- Additive migration: retain the already-created Master Data tables and records.
ALTER TABLE "materials" ADD COLUMN "spct_code" VARCHAR(100);
CREATE INDEX "materials_spct_code_idx" ON "materials"("spct_code");
ALTER TABLE "materials" ADD CONSTRAINT "materials_spct_code_not_blank"
  CHECK ("spct_code" IS NULL OR length(btrim("spct_code")) > 0);

-- Code normalization rules are still awaiting business confirmation.
-- Keep codes as entered (trim only); do not silently change case or prescribe a code format.
ALTER TABLE "materials" DROP CONSTRAINT "materials_code_format";
ALTER TABLE "materials" ADD CONSTRAINT "materials_code_format"
  CHECK (length("code") > 0 AND "code" = btrim("code") AND "code" !~ '[[:cntrl:]]');
ALTER TABLE "suppliers" DROP CONSTRAINT "suppliers_code_format";
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_code_format"
  CHECK (length("code") > 0 AND "code" = btrim("code") AND "code" !~ '[[:cntrl:]]');
ALTER TABLE "project_sites" DROP CONSTRAINT "project_sites_code_format";
ALTER TABLE "project_sites" ADD CONSTRAINT "project_sites_code_format"
  CHECK (length("code") > 0 AND "code" = btrim("code") AND "code" !~ '[[:cntrl:]]');
