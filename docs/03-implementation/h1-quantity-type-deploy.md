# H1 — Loại số lượng vật tư (NGUYÊN DƯƠNG / THẬP PHÂN)

> Nhánh: `feature/h1-quantity-type`
> Cột DB: `materials.quantity_type VARCHAR(10) NOT NULL DEFAULT 'INTEGER'`
> Trạng thái: **code xong — chờ BA duyệt dữ liệu để bật cờ**

## 1. Vì sao có H1

BA (2026-12-06) yêu cầu: 20 mã vật tư trong file `Vat_tu_so_thap_phan.xlsx` được
nhập/xuất bằng **SỐ THẬP PHÂN** (tối đa 3 chữ số lẻ); tất cả vật tư còn lại
chỉ nhập/xuất bằng **SỐ NGUYÊN DƯƠNG**.

Để không phải sửa code mỗi khi BA đổi ý kiến, loại số lượng được lưu **theo từng
mã vật tư** trong cột `materials.quantity_type`, không hardcode trong code.

## 2. Cờ cấu hình `ENFORCE_QUANTITY_TYPE` (mặc định TẮT)

Cột `quantity_type` mới có, dữ liệu cũ đều là `INTEGER`. Nếu bật kiểm tra ngay
thì mọi dữ liệu lịch sử có số lẻ sẽ bị chặn → hỏng chức năng đang chạy ổn.

Vì vậy kiểm tra được bật/tắt bằng biến môi trường:

| Giá trị | Tác dụng |
|---|---|
| *(không set)* / `false` / `0` / `no` / `off` | **TẮT** — hành vi y như trước H1 |
| `true` / `1` / `yes` / `on` | **BẬT** — chặn số thập phân ở vật tư `INTEGER` |

Khi **TẮT**, hệ thống vẫn kiểm tra:
- định dạng số lượng (`Decimal(18,3)`: 15 chữ số nguyên + 3 chữ số lẻ),
- số lượng > 0.

Chỉ **KHÔNG** chặn phần thập phân trên vật tư `INTEGER`.

### 2.1. THỨ TỰ TRIỂN KHAI (bắt buộc theo thứ tự này)

| Bước | Hành động | Kết quả mong đợi |
|---|---|---|
| **1** | Deploy code H1 **với cờ TẮT** (mặc định) | Hệ thống chạy y như cũ. Migration additive — dữ liệu cũ giữ nguyên `INTEGER`. |
| **2** | Chạy seed **dry-run** để xem kết quả: `npx ts-node prisma/seed-quantity-type.ts` | Báo cáo: sẵn sàng set / chờ BA chốt / mã thiếu trong danh mục. **Chưa ghi gì vào DB.** |
| **3** | **BA duyệt** file `Vat_tu_so_thap_phan.xlsx` + **chốt `NHÔMTHANH`** + duyệt 6 mã thiếu trong danh mục | Danh sách 20 mã thập phân chốt xong. |
| **4** | Chạy seed **ghi thật**: `npx ts-node prisma/seed-quantity-type.ts --apply` | Các mã BA duyệt được set `DECIMAL`. |
| **5** | **BẬT cờ**: `ENFORCE_QUANTITY_TYPE=true` (biến môi trường) | Bắt đầu chặn số thập phân ở vật tư `INTEGER` — có báo lỗi sớm kèm mã vật tư + dòng. |
| **6** | Đối chiếu báo cáo nhật ký trong 1–2 tuần | Nếu có dòng lịch sử bị chặn oan → tắt cờ, báo BA, sửa cờ `DECIMAL` cho mã đó, bật lại. |

> ⚠️ **Không được bật cờ trước bước 4.** Bật sớm sẽ chặn nhầm các mã thập phân
> chưa được BA duyệt → kế toán không lưu được phiếu nháp.

> ⚠️ **Không được chạy `--apply` trước bước 3.** Seed ghi `DECIMAL` cho mã BA
> chưa duyệt sẽ khóa vĩnh viễn việc nhập bằng số nguyên ở những mã đó.

### 2.2. Tắt cờ khẩn cấp

Đặt `ENFORCE_QUANTITY_TYPE=false` (hoặc xoá biến) → restart backend → hệ thống
trở lại hành vi trước H1 ngay lập tức. **Không cần rollback migration.**

## 3. Kiểm tra ở đâu (tầng API, lỗi sớm)

BA yêu cầu (2026-12-07): lỗi phải ra **sớm** — khi tạo/sửa phiếu **nháp**, không
phải đợi tới lúc duyệt phiếu mới gặp lỗi. Thông báo phải rõ **mã vật tư** và
**dòng** nào sai.

| Đường ghi | Nơi kiểm tra | File |
|---|---|---|
| Tạo phiếu nháp **nhập** | `InboundCatalogAdapter.validateLine()` | `backend/src/modules/inbound-voucher/prisma-catalog.adapter.ts` |
| Sửa phiếu nháp **nhập** | `PrismaInboundRepositoryAdapter.replace()` → cùng `validateLine()` | `backend/src/modules/inbound-voucher/prisma-inbound-repository.adapter.ts` |
| Tạo/sửa phiếu **xuất** | `OutboundVoucherService.create()` / `.update()` | `backend/src/modules/outbound-voucher/outbound-voucher.service.ts` |
| Tạo/sửa phiếu **thu hồi** | `RecoveryService.create()` / `.update()` | `backend/src/modules/recovery/recovery.service.ts` |
| `PATCH /stocktakes/:id/counts` | `StocktakeService.recordCounts()` | `backend/src/modules/stocktake/stocktake.service.ts` |
| **Ghi sổ tồn** (tất cả) | `InventoryCoreService.resolveLines()` | `backend/src/modules/inventory-core/inventory-core.service.ts` |

Hàm kiểm tra dùng chung: `backend/src/common/quantity-type.guard.ts`
(`assertQuantityTypeAllowed`, `assertMaterialCodeQuantityAllowed`).

Mã lỗi: **HTTP 400** với `code = QUANTITY_MUST_BE_INTEGER`, message có kèm
**mã vật tư** + **số dòng**.

> Lớp kiểm tra ở tầng API dùng **hàm thuần** (không qua DI) để không phải sửa
> lại toàn bộ fixture test của các module hiện có.

## 4. Import dữ liệu lịch sử (bảng kê nhập/xuất)

Mỗi phiếu trong import là **MỘT transaction riêng**. Nếu để tầng ghi sổ ném lỗi
thì **cả phiếu bị rollback** — mất luôn các dòng hợp lệ khác trong cùng phiếu.

Vì vậy kiểm tra được đặt ở **tầng kế hoạch** (`scripts/data-import/plan-builder.ts`):
- dòng có số lẻ ở vật tư `INTEGER` → **bị loại RIÊNG**, ghi vào danh sách
  `rejected` với `status = FRACTIONAL_QUANTITY_ON_INTEGER_MATERIAL`, kèm mã vật
  tư, số lượng và **số dòng Excel** (`sourceLineKey` = `{sheet}:{excel_row}`);
- **các dòng hợp lệ khác trong cùng phiếu vẫn được ghi sổ bình thường**;
- **không làm hỏng cả file** — phần còn lại import thành công.

Nếu **không đọc được** cột `quantity_type` từ DB (map rỗng) → **không loại dòng
nào**, giữ nguyên hành vi cũ.

## 5. FE

- `frontend/src/features/quantity-type.ts`: `quantityPrecision` (INTEGER →
  `precision 0` / `step 1`; DECIMAL → `precision 3` / `step 0.001`),
  `isQuantityAllowed`, `normalizeQuantityValue`, `quantityErrorMessage`.
- Phiếu nháp nhập: cột "SL PHIẾU GIAO" và "SL KIẾM ĐẾM" dùng `precision`/`step`
  theo loại vật tư; form rule chặn số thập phân cho vật tư `INTEGER` ngay tại chỗ.
- Phiếu xuất: `lineError()` chặn số thập phân cho vật tư `INTEGER`.
- Danh mục vật tư + adapter trả thêm `quantityType`.

## 6. Kiểm thử

| Tầng | Lệnh | Kết quả |
|---|---|---|
| BE unit | `npx jest` | 637/637 |
| BE e2e | `npm run test:e2e -- --runInBand` | xem báo cáo giao bàn |
| FE | `npm test` (vitest) | xem báo cáo giao bàn |
| Import script | `npx jest --config scripts/jest.config.js` | 79/79 |

Test trọng yếu:
- `backend/src/common/quantity-type.spec.ts` — cờ bật/tắt, định dạng, thập phân.
- `backend/src/modules/inventory-core/inventory-core.quantity-type.spec.ts` — cờ bật/tắt trên cả 3 đường ghi tồn.
- `backend/test/quantity-type-api.e2e-spec.ts` — **gọi API thật** (HTTP) cho 4 đường ghi: nhập / xuất / thu hồi / PATCH counts kiểm kê; cờ bật → 400 kèm mã vật tư + dòng; cờ tắt → không chặn.
- `backend/scripts/data-import/quantity-type.spec.ts` — loại dòng thập phân ở tầng kế hoạch, không loại dòng hợp lệ cùng phiếu.

## 7. Việc còn chờ BA

1. Duyệt `Vat_tu_so_thap_phan.xlsx` (15 mã chờ chốt + 6 mã thiếu trong danh mục).
2. Chốt `NHÔMTHANH`.
3. Sau khi chốt → chạy seed `--apply` → bật cờ theo bảng ở mục 2.1.

Chi tiết câu hỏi BA còn mở: `docs/01-business/open-questions.md` (mục 7).
