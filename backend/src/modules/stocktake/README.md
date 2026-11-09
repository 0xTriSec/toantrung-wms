# Stocktaking API

## Tích hợp

AppModule của nhánh này dùng StocktakeModule.registerAsync với StocktakeCatalogAdapter thật được Nest quản lý bằng provider và inject vào factory; không khởi tạo bằng new trong AppModule. Kiểm tra kho, vật tư active và lô thuộc vật tư bằng Prisma transaction được truyền vào; không import Outbound hoặc thay adapter bằng test double trong runtime.

## API

Prefix `/api/v1`.

| Method | Path | Permission |
|---|---|---|
| POST | /stocktakes | stocktake:manage |
| GET | /stocktakes | stocktake:manage |
| GET | /stocktakes/:id | stocktake:manage |
| PATCH | /stocktakes/:id/counts | stocktake:manage |
| POST | /stocktakes/:id/submit | stocktake:manage |
| POST | /stocktakes/:id/approve | stocktake:approve |

Tạo: `{ warehouseId, stockTakeNumber, stockTakePeriod, stockTakeDate: 'YYYY-MM-DD', note?, lines: [{ materialCode, batchId? }] }`. Snapshot lấy tồn hiện tại trong transaction RepeatableRead tại lúc tạo đợt, không phải historical lookup theo stockTakeDate.

Nhập thực kiểm: `{ lines: [{ detailId, actualQuantity, discrepancyReason? }] }`. actualQuantity là chuỗi Decimal(18,3) không âm. Dòng phải thuộc đợt, chưa đếm, đợt ở IN_PROGRESS. Batch được validate trước khi ghi; transaction khóa hàng đợt. Chưa hỗ trợ recount: sửa kết quả đã đếm cần workflow riêng có lưu vết.

Workflow: IN_PROGRESS -> PENDING_APPROVAL -> APPROVED. Gửi duyệt yêu cầu mọi dòng đã đếm; từng chênh lệch khác 0 phải có lý do. Duyệt yêu cầu stocktake:approve, ghi actor/time vào header. Các bước này chỉ xác nhận kết quả, KHÔNG điều chỉnh Inventory hoặc tạo movement.

## Persistence và audit

Chọn cột thường do ứng dụng quản lý để khớp migration PostgreSQL hiện có. Service ghi actualQuantity/isCounted/discrepancyQuantity/countedById/countedAt trong cùng transaction. Chênh lệch = actualQuantity - systemQuantity bằng Prisma.Decimal.

Chưa đếm: isCounted=false, DB actualQuantity placeholder 0, discrepancyQuantity NULL; response actualQuantity/discrepancyQuantity NULL. Đã đếm 0: isCounted=true và actualQuantity='0.000'. Không nhầm placeholder với thực kiểm 0.

Schema đã bỏ dbgenerated/chú thích generated sai cho discrepancyQuantity. Migration 20261108020000_stocktake_discrepancy_integrity thêm actor/time, backfill chênh lệch của dòng cũ theo công thức, và CHECK bảo đảm discrepancy khớp trạng thái đếm. Không gán actor/time giả cho lịch sử cũ không có thông tin.

Migration chạy trong transaction; cần kiểm tra backup, lock và khả năng vượt Decimal(18,3) của dữ liệu legacy trước khi triển khai production. Không tự chạy migration trên DB chung/production. Không chỉnh migration cũ.

## Kiểm thử

```sh
cd backend
npm run build
npx tsc --noEmit --incremental false
npx eslint 'src/modules/stocktake/**/*.ts'
npm test -- --runInBand
npm run test:e2e -- --runInBand
```

E2E cần NODE_ENV=test, DATABASE_URL và STOCKTAKE_TEST_DATABASE_URL (hoặc MASTER_DATA_TEST_DATABASE_URL chuyên dụng của CI) trỏ DB riêng kết thúc _test đã migration/seed. Không commit cấu hình chứa credentials.

backend/test/stocktake.e2e-spec.ts dùng AppModule/JWT/adapter/Prisma thật: persist snapshot/actual/difference dương/âm/0, chưa đếm/đếm 0, actor/time, snapshot bất biến, chặn recount, submit/approve permissions, JWT 401/403, DB CHECK và Inventory không thay đổi.

Kết quả local mới: unit module 28/28, toàn unit backend 141/141; feature E2E 5/5, toàn E2E 107/107. Chờ CI commit cuối PASS trước Ready. Không tự merge hoặc Projects Done.

Giữ nguyên backend/test/jest-e2e.json theo develop. E2E Kiểm kê nằm trong backend/test để lệnh test:e2e và CI hiện có tự khám phá, không cần đổi rootDir toàn cục.
