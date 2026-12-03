# PR #101 — E2E gợi ý thu hồi → phiếu xuất → xác nhận lặp

## Contract đã chốt

- `transactionDate` là ngày nghiệp vụ, dùng lọc kỳ theo giờ Việt Nam. Ngày duyệt/tạo chứng từ/audit không được suy ra thứ tự Inventory Core ghi sổ thành công.
- Phải giữ đúng kho được gợi ý (`warehouseCode` ánh xạ kho UUID qua API) và đúng lô (`lotId` → `batchId` khi tạo phiếu xuất).
- Xác nhận phiếu chỉ trừ tồn đúng kho/vật tư/lô một lần; xác nhận lại không phát sinh trừ tồn hoặc bút toán thứ hai.

## Bằng chứng tích hợp

Nguồn test: `backend/test/inventory-query.e2e-spec.ts`, test tham số hóa:

`connects a %s recovered suggestion to partial outbound confirmation and idempotent replay without touching other stock`

Chạy độc lập cho **TOT** và **TAI_SU_DUNG**. Dữ liệu giả, schema PostgreSQL ngẫu nhiên riêng, migration thật; dùng AppModule, JWT và adapter/Core thật, không mock đường tạo/duyệt/xác nhận.

1. Tạo hai kho thu hồi, một vật tư hoạt động, hai lô có cùng mã hiển thị nhưng khác UUID, công trình nguồn và người nhận giả. Lập phiếu trả kèm condition tương ứng, gọi `InventoryCoreService.postReturn` trong transaction để ghi ledger và balance thống nhất.
2. `GET /api/v1/ai-report/reuse-suggestions?materialCode=...`; lấy gợi ý kho A/lô 1, kiểm tra QC badge, mã lô và công trình.
3. `GET /api/v1/warehouses/all`; tìm **đúng** warehouseCode trong gợi ý, kiểm tra loại RETURNS và lấy UUID kho.
4. `POST /api/v1/outbound-vouchers`: warehouseId từ bước 3; batchId bằng **lotId của gợi ý**, số lượng `3.125`.
5. Duyệt bằng GENERAL_ACCOUNTANT, xác nhận bằng WAREHOUSE_ACCOUNTANT; cả nháp và duyệt đều không đổi tồn.
6. Gửi lại `/confirm` cùng phiếu; kiểm tra response, balance, ledger và báo cáo.

| Chiều tồn | Trước | Sau xác nhận lần 1 | Sau xác nhận lần 2 |
|---|---:|---:|---:|
| Kho A, lô 1 được gợi ý | 10.125 | 7.000 | 7.000 |
| Kho A, lô 2 (cùng mã lô hiển thị, UUID khác) | 20.250 | 20.250 | 20.250 |
| Kho B, lô 1 | 30.375 | 30.375 | 30.375 |
| Bút toán nguồn OUTBOUND_VOUCHER của phiếu | 0 | 1 | 1 |

Test đối chiếu mọi inventory row của vật tư: closing/imported/exported của các chiều đối chứng không đổi; bút toán xuất có đúng warehouseId/materialCode/batchId, quantity `3.125`. Query báo inbound `10.125`, outbound `3.125`, closing `7`; gợi ý sau xuất còn `7`. Kết quả chứng minh luồng HTTP backend khi client truyền đúng kho/lô; không thay thế test frontend giữ lựa chọn khi lập phiếu.

Không sửa production module xuất hoặc Inventory Core trong PR này. Quyền create/approve/confirm chỉ bổ sung vào fixture JWT của schema test.

## Phạm vi sequence chưa hoàn tất

Schema InventoryTransaction chưa lưu timestamp/sequence posting độc lập. Core hiện ghi transactionDate từ ngày nghiệp vụ; khóa nguồn và unique source-line chống ghi trùng, không chứng minh thứ tự giữa các posting khác nhau.

Biểu thức SQL hiện tại kế thừa từ develop còn dùng thời gian duyệt/tạo/audit và UUID để xếp hiển thị. **Không coi rank này là thứ tự ghi sổ chuẩn.** Đã bỏ chú thích gây hiểu nhầm; chưa đổi SQL/order hoặc backfill khi chưa có trường chính thức. **Thẻ kho đã ngừng trả số dư từng dòng:** balance=null, runningBalanceStatus=UNAVAILABLE_PENDING_POSTING_ORDER, orderStatus=DISPLAY_ONLY. Tổng kỳ vẫn tính bằng Decimal độc lập thứ tự. Frontend hiển thị dấu — và thông báo chưa xác minh; AI không diễn giải số dư từng dòng.

Việc riêng cần Core/DB Owner phối hợp:

1. Lưu thứ tự posting ổn định cùng transaction ghi ledger/balance; xác định rõ thứ tự ghi nhận thành công dưới concurrent transaction (chỉ cấp số trước commit chưa chứng minh thứ tự commit thành công).
2. Quy định thứ tự các dòng trong một posting và tiêu chí khi có cùng mốc.
3. Dữ liệu cũ giữ “thứ tự trong ngày chưa xác định”; không suy đoán UUID, ngày duyệt/tạo hoặc giờ giả. Chốt contract response cho trạng thái chưa xác định, không tự backfill.
4. Query dùng nguồn thứ tự mới trong cả row_number và ORDER BY rồi thêm E2E nhiều trả/xuất cùng ngày, đối chiếu balance từng dòng. Test replay trong tài liệu này **không phải** test chứng minh sequence.

Vì vậy mục E2E nối gợi ý → xuất → xác nhận lặp đã có bằng chứng, nhưng **mục sequence vẫn chưa hoàn tất trong PR #101**.

## Chạy kiểm chứng

Tại backend, với `INVENTORY_QUERY_TEST_DATABASE_URL` là DB test riêng:

```powershell
npm.cmd run build
npm.cmd test -- --runInBand
npm.cmd run test:e2e -- --runInBand test/inventory-query.e2e-spec.ts
```

Không đưa Excel doanh nghiệp hoặc DB vận hành vào fixture. Khi CI không có Excel BA, 7 test gốc phải ghi skipped; 180/180 là đối chiếu local bảng ngưỡng, không phải ánh xạ mã gốc hoặc bằng chứng sequence.


## Fresh snapshot evidence — 2026-12-03

Base HEAD: fe260dd. The new assertions are local, uncommitted changes; these results are not CI evidence for a new SHA or a deployed environment.

Test file: backend/test/inventory-query.e2e-spec.ts.
Test: connects a %s recovered suggestion to partial outbound confirmation and idempotent replay without touching other stock (TOT and TAI_SU_DUNG).

The test now calls both GET /api/v1/stock-reports and GET /api/v1/ai-report/inventory-summary with identical from/to, warehouseCode, materialCode and stockType filters before posting. It checks identical items, total and period, and valid asOf values. It then creates, approves and confirms an outbound voucher through real HTTP controllers and Inventory Core. Immediately after confirmation returns, it calls both reports again without waiting for cache expiry. No direct SQL ledger insertion substitutes for this posting.

Selected lot before: opening 0, inbound 10.125, outbound 0, closing 10.125.
Selected lot after: opening 0, inbound 10.125, outbound 3.125, closing 7.
The two APIs agree, and each endpoint's after.asOf is strictly greater than its before.asOf. The response timestamps need not equal each other: each API starts its own PostgreSQL snapshot. asOf is snapshot transaction time, not the official posting sequence or a push-update timestamp.

Local results (isolated PostgreSQL 16 container on port 55432, random schema, real migrations/JWT/Core):
- npm.cmd run build: exit 0.
- npm.cmd test -- --runInBand inventory-query stock-card-safety: 5 suites, 87 passed, 0 failed, 0 skipped.
- npm.cmd run test:e2e -- --runInBand test/inventory-query.e2e-spec.ts: 1 suite, 21 passed, 0 failed, 0 skipped (46.231 s).
- 30,000-row HTTP report sample in that run: 1,745 ms; one local sample, not production p95.

Scope: proves fresh backend reads after committed Core posting in local E2E. Does not prove the deployed server runs this code, production realtime, frontend auto-refresh, or per-movement posting order. Repeat before/post/after calls against the deployed test environment before making that claim. No company workbook was uploaded. No push or PR update was performed for this run.
