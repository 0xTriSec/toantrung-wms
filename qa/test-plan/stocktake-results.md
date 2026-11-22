# Kết quả kiểm kê — GĐ6 nghiệm thu (chỉ điều đã kiểm chứng)

Ngày: 2026-11-21. Nhánh: `feature/data-import-wave2-apply-verify` (không đổi nhánh, không commit/push).
Phạm vi: R1–R6, K1–K7 theo yêu cầu phân hệ Kiểm kê. Thao tác thật trên trình duyệt + DB QA chưa chạy trong phiên này (thiếu backend QA đang chạy) — ghi rõ `CHƯA CHẠY`, không bịa bằng chứng.

## 1. Hồi quy đã chạy (bằng chứng lệnh thật)

| Suite | Lệnh | Kết quả |
|---|---|---|
| FE kiểm kê liên quan | `npm run test -- stocktakeG2.red.test.ts stocktakeCreate.test.ts stocktakeAccess.test.ts authPages.test.tsx AppRoutes.test.tsx` (trong `frontend/`) | 5 files passed, 37 tests passed |
| FE kiểm kê lõi | `npm run test -- stocktakeG2.red.test.ts stocktakeCreate.test.ts` | 2 passed, 10 passed |
| FE typecheck | `npx tsc --noEmit` (trong `frontend/`) | xanh, không lỗi |
| BE stocktake | `npx jest src/modules/stocktake --silent` (trong `backend/`) | 5 suites passed, 43 tests passed (gồm `stocktake-cancel.spec.ts` 4 tests + `stocktake-display-names.spec.ts` 2 tests) |
| FE toàn bộ | `npm run test` | CÒN ĐỎ 2 tests ngoài phạm vi kiểm kê: `dashboard/team4Modules.test.ts` (1) + `supplier-portal/SupplierPortal.test.tsx` (1) — cần sửa riêng, không chặn gói kiểm kê |

## 2. Bảng K1–K7 (trạng thái trung thực)

| Kịch bản | Trạng thái | Ghi chú |
|---|---|---|
| K1 Thông báo theo vai trò | ĐÃ CODE + test `stocktakeG2.red.test.ts` xanh; CHƯA CHẠY thao tác thật KHO/KTT/GĐ | `getPendingNotice()` phân 5 vai trò x 3 trạng thái; cần chạy browser GĐ6 |
| K2 Giao diện sạch + định dạng số | ĐÃ CODE + test `formatViQty` xanh; quét còn sót ~10 comment `backend/snapshot/...` trong `Stocktake.tsx` (chỉ comment, không render UI) | UI render đã sạch chữ kỹ thuật; comment code không hiện cho người dùng |
| K3 Form tạo đợt | ĐÃ CODE modal 760px + test `stocktakeCreate.test.ts` xanh; CHƯA CHẠY browser (gợi ý, gõ tay, chặn trùng, khóa nút, 403/503) | Cần chạy K3 khi có backend QA |
| K4 Danh sách mã + tên người | ĐÃ CODE (`docToBatch` dùng `stockTakeNumber` + `stockTakerName`) + test `stocktake-display-names.spec.ts` xanh; CHƯA CHẠY browser | Cần kiểm mã dễ đọc + tên người thật |
| K5 Xóa đợt + tồn không đổi | ĐÃ CODE (cancel + audit + loại CANCELLED) + test `stocktake-cancel.spec.ts` xanh (không gọi inventory/inventoryTransaction); CHƯA CHẠY SQL trước–sau + browser 2 phiên | Cần SELECT `inventories`/`inventory_transactions` trước–sau |
| K6 Nhật ký kiểm kê | ĐÃ CODE (5 actions + entity `stocktake` + Việt hóa); CHƯA CHẠY browser lọc/tìm kiếm/phân trang + đối chiếu `audit_logs` | Cần chạy khi có BE QA |
| K7 Hồi quy vai trò | CHƯA CHẠY thao tác thật (KHO/KTT/GĐ/NCC/SALES + phiếu nhập/xuất/nhật ký) | Chờ môi trường QA |

## 3. Bất biến tồn kho

- Test `stocktake-cancel.spec.ts` assert mọi mock `inventory.*` và `inventoryTransaction.*` không được gọi khi cancel.
- Test `stocktake.service.spec.ts` cũ assert kiểm kê không ghi tồn — vẫn xanh sau thay đổi.
- SQL trước–sau trên QA: CHƯA CHẠY (ghi nợ GĐ6 khi có DB QA).

## 4. So sánh bề mặt API (chỉ thêm, không đổi)

- MỚI: `POST /stocktakes/:id/cancel` (body `{reason >= 5 ký tự}`), query `GET /stocktakes?includeCancelled=true`.
- Response `doc` THÊM: `stockTakerName`, `stockTakerUsername`, `approvedByName`, `warehouseCode`, `warehouseName`, `materialName`, `unit`, `batchCode`, `countedByName`.
- `GET /audit-logs`: THÊM giá trị lọc `action=STOCKTAKE_CREATE|COUNT|SUBMIT|APPROVE|CANCEL`, `entity=stocktake`. Không đổi giá trị cũ.
- Không đổi route, mã trạng thái, quyền hiện có (`stocktake:manage` tạo/ghi/gửi; `stocktake:approve` duyệt + xóa chờ duyệt).
