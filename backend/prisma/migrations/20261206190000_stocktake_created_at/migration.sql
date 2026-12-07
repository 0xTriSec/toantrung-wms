-- BA 2026-12-06 (V2.10): thêm cột created_at cho stock_take_notes.
--
-- MỤC ĐÍCH: sắp xếp danh sách đợt kiểm kê theo thời điểm TẠO thật, để đợt
-- vừa tạo luôn nằm đầu danh sách (/stocktake).
--
-- VÌ SAO KHÔNG DÙNG stock_take_number: mã do FE sinh theo dạng
-- `KK-<KHO>-<YYYYMMDD>-<base36(Date.now())>`. Hậu tố là timestamp base36, nhưng
-- collation `en_US.utf8` của Postgres xếp theo locale (chữ/số xen kẽ) KHÔNG theo
-- thứ tự số -> ví dụ 'KK-KCTY-20261206-RS' > 'KK-KCTY-20261206-3UW' dù 3UW
-- được tạo sau. Vì vậy cần cột thời gian thật.
--
-- AN TOÀN: additive (chỉ thêm cột), không xoá/sửa cột cũ, không đổi hợp đồng API.
--
-- CÁCH LÀM (3 bước):
-- 1. Thêm cột nullable (không có default) -> dữ liệu cũ = NULL.
-- 2. Backfill cho các đợt đã tồn tại: dùng `stock_take_date` (ngày kiểm kê) làm
--    mốc thời gian tạo ước tính. Nếu để NULL thì đợt cũ sẽ bị đẩy xuống cuối
--    (NULL sort cuối khi DESC) -> sai ngược với mong muốn "đợt mới lên đầu".
-- 3. Set NOT NULL + DEFAULT now() cho các đợt tạo từ giờ.

-- 1) Thêm cột nullable
ALTER TABLE "stock_take_notes"
ADD COLUMN "created_at" TIMESTAMP;

-- 2) Backfill: mốc thời gian tạo ước tính cho đợt cũ = ngày kiểm kê.
--    Các đợt cùng ngày được rải đều theo thứ tự mã (tie-break ổn định), vì
--    `stock_take_number` không dùng để sort nên thứ tự này chỉ mang tính
--    hiển thị, không ảnh hưởng logic.
--    Dùng CTE vì Postgres không cho window function trong UPDATE.
WITH ranked AS (
  SELECT
    id,
    "stock_take_date"::timestamp
      + (row_number() OVER (
          ORDER BY "stock_take_date" DESC, "stock_take_number" DESC
        ) * INTERVAL '1 millisecond') AS ts
  FROM "stock_take_notes"
  WHERE "created_at" IS NULL
)
UPDATE "stock_take_notes" AS n
SET "created_at" = r.ts
FROM ranked AS r
WHERE n.id = r.id;

-- 3) Chặn NULL + default cho đợt tạo mới
ALTER TABLE "stock_take_notes"
ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "created_at" SET NOT NULL;

-- Index phục vụ ORDER BY created_at DESC (danh sách đợt kiểm kê).
CREATE INDEX "stock_take_notes_created_at_idx"
ON "stock_take_notes" ("created_at" DESC);
