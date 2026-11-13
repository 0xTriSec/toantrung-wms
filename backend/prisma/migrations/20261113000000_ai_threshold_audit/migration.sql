-- GĐ4: ngưỡng cảnh báo nhập kho (BA) + nhật ký hoạt động thật. Chỉ thêm bảng mới.
CREATE TABLE "material_thresholds" (
  "material_code" TEXT NOT NULL,
  "group_code" VARCHAR(5),
  "safety_months" DECIMAL(18,3),
  "manual_threshold" DECIMAL(18,3),
  "updated_by" TEXT,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "material_thresholds_pkey" PRIMARY KEY ("material_code")
);

CREATE TABLE "audit_logs" (
  "id" TEXT NOT NULL,
  "actor_id" TEXT,
  "action" VARCHAR(50) NOT NULL,
  "entity" VARCHAR(50),
  "entity_id" VARCHAR(100),
  "detail" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_audit_logs_action_created" ON "audit_logs"("action", "created_at");
CREATE INDEX "idx_audit_logs_entity" ON "audit_logs"("entity", "entity_id");
