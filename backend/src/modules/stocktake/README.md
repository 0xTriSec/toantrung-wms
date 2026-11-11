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

PR đề xuất cột thường do ứng dụng quản lý để khớp SQL migration nền; cần DB Owner xác nhận phương án trước merge/triển khai. Lần rebase này giữ nguyên schema và migration của PR, không tự đổi thiết kế. Service ghi actualQuantity/isCounted/discrepancyQuantity/countedById/countedAt trong cùng transaction. Chênh lệch = actualQuantity - systemQuantity bằng Prisma.Decimal.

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

backend/test/stocktake.e2e-spec.ts dùng AppModule/JWT/adapter/Prisma thật: persist snapshot/actual/difference dương/âm/0, chưa đếm/đếm 0, actor/time, snapshot bất biến, chặn recount, submit/approve permissions, JWT 401/403, DB CHECK và Inventory không thay đổi. Bốn regression bổ sung kiểm tra kho/vật tư/lô không hợp lệ, lý do chênh lệch và trạng thái duyệt, hai request đếm cùng dòng (một thành công, một 409), rollback toàn bộ số lượng/audit khi PostgreSQL lỗi sau lần ghi dòng đầu. Trigger gây lỗi chỉ được tạo/dọn trong DB test riêng.

Kết quả local mới sau rebase lên develop đã merge #41: build/typecheck/lint và prisma validate PASS; unit module 28/28, toàn unit backend 190/190; E2E Kiểm kê 9/9, toàn PostgreSQL E2E 125/125. Chờ CI commit cuối PASS và Leader/DB Owner review; không tự merge hoặc Projects Done.

Giữ nguyên backend/test/jest-e2e.json theo develop. E2E Kiểm kê nằm trong backend/test để lệnh test:e2e và CI hiện có tự khám phá, không cần đổi rootDir toàn cục.

## Review còn cần xác nhận

- Chưa có luồng bổ sung lý do sau khi đã đếm: recordCounts hiện nhận dòng thiếu lý do; submit chặn nếu có chênh lệch thiếu lý do; ghi lại dòng đã đếm trả ALREADY_COUNTED. Cần Leader/BA chốt chặn thiếu lý do sớm hay workflow sửa có audit. Không tự mở sửa/recount trong lần rebase này.
- Migration backfill tất cả discrepancy theo isCounted và thêm CHECK; không suy ra người/thời gian đếm lịch sử. Hai cột audit nullable, FK ON DELETE SET NULL. DB Owner cần xác nhận cách giữ audit khi tài khoản bị xóa.
- Giới hạn Decimal(18,3) là 999999999999999.999 về trị tuyệt đối. Cần kiểm tra actual-system của dữ liệu legacy trước deploy; schema không có CHECK buộc systemQuantity không âm, nên không thể mặc định hiệu luôn nằm trong giới hạn cột. Chưa kiểm tra dữ liệu production.
- Test local chỉ dùng DB test riêng được cấp phép. DB này đã có migration Stocktake; lần kiểm thử sau rebase chỉ bổ sung migration Outbound đã merge để chạy cùng ứng dụng chính. Không coi kết quả fixture/E2E là diễn tập migration trên dữ liệu legacy thực.
