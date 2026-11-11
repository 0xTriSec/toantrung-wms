// Trợ lý AI GĐ1: chỉ thêm 2 bảng mới, không sửa bảng hiện có.
CREATE TABLE "ai_settings" (
  "id" TEXT NOT NULL DEFAULT 'singleton',
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "docs_only_mode" BOOLEAN NOT NULL DEFAULT false,
  "daily_limit_per_user" INTEGER NOT NULL DEFAULT 50,
  "daily_token_budget" INTEGER NOT NULL DEFAULT 500000,
  "model" TEXT NOT NULL DEFAULT 'gemini-2.0-flash',
  "updated_by" TEXT,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_settings_pkey" PRIMARY KEY ("id")
);

-- Ghi một dòng duy nhất cho công tắc chung.
INSERT INTO "ai_settings" ("id", "enabled", "docs_only_mode", "daily_limit_per_user", "daily_token_budget", "model")
VALUES ('singleton', false, false, 50, 500000, 'gemini-2.0-flash')
ON CONFLICT ("id") DO NOTHING;

CREATE TABLE "ai_usage_logs" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'chat',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "latency_ms" INTEGER,
  "status" TEXT NOT NULL,
  "error_code" TEXT,
  "refusal_group" TEXT,
  "tools_used" TEXT[] NOT NULL DEFAULT '{}',
  "input_tokens" INTEGER,
  "output_tokens" INTEGER,
  "question_preview" VARCHAR(200),
  CONSTRAINT "ai_usage_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_ai_usage_logs_user_created" ON "ai_usage_logs"("user_id", "created_at");
CREATE INDEX "idx_ai_usage_logs_created" ON "ai_usage_logs"("created_at");

-- Nhat ky kiem toan doi cai dat AI (bang rieng cua module AI, khong dung bang chung).
CREATE TABLE "ai_setting_audits" (
  "id" TEXT NOT NULL,
  "actor_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "before" JSONB,
  "after" JSONB,
  CONSTRAINT "ai_setting_audits_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_ai_setting_audits_created" ON "ai_setting_audits"("created_at");
