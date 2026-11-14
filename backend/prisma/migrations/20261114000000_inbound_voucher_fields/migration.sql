-- Inbound voucher fields missing from GoodsReceiptNote (BA UC02: received date, project, note, version, confirm actor).
ALTER TABLE "goods_receipt_notes" ADD COLUMN "received_date" DATE;
ALTER TABLE "goods_receipt_notes" ADD COLUMN "project_id" TEXT;
ALTER TABLE "goods_receipt_notes" ADD COLUMN "note" TEXT;
ALTER TABLE "goods_receipt_notes" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "goods_receipt_notes" ADD COLUMN "confirmed_by_id" TEXT;
ALTER TABLE "goods_receipt_notes" ADD COLUMN "confirmed_at" TIMESTAMP;

ALTER TABLE "goods_receipt_notes" ADD CONSTRAINT "goods_receipt_notes_project_id_fkey"
  FOREIGN KEY ("project_id") REFERENCES "project_sites"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "goods_receipt_notes" ADD CONSTRAINT "goods_receipt_notes_confirmed_by_id_fkey"
  FOREIGN KEY ("confirmed_by_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "idx_goods_receipt_project" ON "goods_receipt_notes"("project_id");
