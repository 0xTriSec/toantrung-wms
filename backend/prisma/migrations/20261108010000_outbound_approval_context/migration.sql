CREATE TABLE "outbound_recipients" (
 "id" TEXT NOT NULL PRIMARY KEY, "code" VARCHAR(50) NOT NULL UNIQUE,
 "name" VARCHAR(200) NOT NULL, "is_active" BOOLEAN NOT NULL DEFAULT true,
 "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE "goods_issue_notes" ADD COLUMN "recipient_id" TEXT,
 ADD COLUMN "issue_date" DATE, ADD COLUMN "approval_digest" VARCHAR(64);
ALTER TABLE "goods_issue_notes" ADD CONSTRAINT "goods_issue_notes_recipient_id_fkey"
 FOREIGN KEY ("recipient_id") REFERENCES "outbound_recipients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "idx_goods_issue_recipient" ON "goods_issue_notes"("recipient_id");
