# Material catalog — frontend

Phạm vi: module Danh mục vật tư và các danh mục liên quan trong giao diện WMS.

> **Giai đoạn 2 (P0.2):** toàn bộ module đọc và ghi qua API BE.
> Trước đây module dùng `localStorage` (`materialStorage.ts`, `catalog.mock.ts`),
> nên danh mục sửa trên UI không đồng bộ về DB — tồn kho và danh mục lệch nhau.
> Các file `materialStorage.ts`, `catalog.mock.ts`, `projectStorage.ts` đã bị xóa.

## Chạy

Tại thư mục frontend: `npm run dev`.
Mở `/material-catalog` theo cổng Vite hiển thị. MainLayout, Header và Sidebar được tái sử dụng.

## Nguồn dữ liệu

| Danh mục | Endpoint BE | Quyền đọc | Quyền ghi |
|---|---|---|---|
| Vật tư | `GET/POST /materials`, `PATCH/DELETE /materials/:id` | `catalog:view` | `catalog:manage` |
| Nhà cung cấp | `GET/POST /suppliers`, `PATCH/DELETE /suppliers/:id` | `catalog:view` | `catalog:manage` |
| Công trình | `GET/POST /project-sites`, `PATCH/DELETE /project-sites/:id` | `catalog:view` | `catalog:manage` |
| Kho | `GET /warehouses/all` | đã đăng nhập | không (danh mục hệ thống) |
| Đơn vị tính | suy ra từ `materials.unit` | `catalog:view` | không (không có bảng riêng) |

Client dùng chung: `catalogApi.ts`. Hook đọc: `useCatalogData.ts`.

## Mô hình dữ liệu

BE chỉ lưu trường có thật trong DB. FE **không** hiển thị trường "ảo".

- `materials`: `code`, `name`, `category` (loại vật tư), `unit` (đơn vị tính),
  `spctCode`, `description`, `isActive`.
  Quy ước trạng thái hiển thị (BA 2026-11-19, FE suy ra, không đổi API/BE):
  `isActive=false` -> "Ngưng sử dụng"; nhóm "VẬT TƯ THU HỒI" -> "Vật tư thu hồi";
  còn lại -> "Đang sử dụng". Bộ lọc Trạng thái vật tư gồm đúng 3 mục này.
  Thứ tự hiển thị chuẩn theo file BA `DANH MỤC VẬT TƯ.xlsx` (2026-11-26):
  LOẠI VẬT TƯ - MÃ VT - TÊN VT - ĐƠN VỊ TÍNH - GHI CHÚ, rồi TRẠNG THÁI và
  THAO TÁC. Cột MÃ SPCT không nằm trong file chuẩn nên chỉ nhập/xem ở form
  Thêm/Sửa và trang chi tiết, không hiện ở bảng danh sách.
- `suppliers`: `code`, `name`, `taxCode`, `address`, `contactName`, `phone`, `email`,
  `description`, `isActive`. Mã là `Account.partnerId` nên BE **cấm sửa mã**.
  UI hiển thị là **Nhà cung cấp** (đổi tên từ "Danh mục đối tác" theo BA 2026-11-26,
  chỉ đổi nhãn — không đổi route `/material-catalog/suppliers`, quyền hay API).
- `project_sites`: `code`, `name`, `address`, `description`, `contractNumber`,
  `status`, `isActive`, `isInternal` (2 trường sau vẫn tồn tại ở DB/API để tương
  thích dữ liệu cũ nhưng UI đã ẩn theo BA 2026-11-25: bỏ cột NỘI BỘ + ĐANG SỬ DỤNG,
  bỏ filter "Trạng thái sử dụng", bỏ 2 switch trong form Thêm/Sửa và 2 dòng trong
  chi tiết, bỏ nút "Ngừng dùng" ở bảng).
  Quy ước trạng thái hiển thị (BA 2026-11-19): `IN_PROGRESS` Đang thi công /
  `COMPLETED` Hoàn thành / `CANCELLED` Đã hủy. BE lưu `status` là string tự do
  nên bản ghi `PLANNED` cũ vẫn đọc được (hiển thị "Chưa triển khai"), chỉ không
  cho chọn mới. Duyệt phiếu xuất chỉ kiểm tra công trình **active** + có
  `contractNumber`, không chặn theo `status`.
- `warehouses`: danh mục hệ thống do migration quản lý — chỉ đọc.

Mã đã tạo được giữ cố định (BE trả `409 CODE_EXISTS` khi trùng).
Ngừng sử dụng = `DELETE` → `isActive = false`, không xóa cứng, không mất tham chiếu.

## Màn hình

- `/material-catalog`: danh sách theo thứ tự LOẠI VẬT TƯ - MÃ VT - TÊN VT - ĐƠN VỊ TÍNH - GHI CHÚ - TRẠNG THÁI - THAO TÁC, tìm mã/tên, lọc trạng thái và loại vật tư, phân trang.
- `/material-catalog/new`: tạo vật tư. Bắt buộc: loại, mã, tên vật tư, đơn vị tính.
- `/material-catalog/materials/:code`: thông tin vật tư. Tồn kho và lịch sử biến động
  thuộc màn Báo cáo tồn / Thẻ kho (cùng nguồn dữ liệu với nghiệp vụ nhập/xuất).
- `/material-catalog/materials/:code/edit`: sửa vật tư. Mã bị khóa để bảo toàn tham chiếu.
- `/material-catalog/suppliers`: Nhà cung cấp — tìm kiếm, xem, thêm, sửa, ngừng dùng.
- `/material-catalog/projects`: danh mục công trình + danh sách phiếu xuất gắn với công trình. UI đã ẩn NỘI BỘ / ĐANG SỬ DỤNG (BA 2026-11-25).

## Quy tắc nghiệp vụ liên quan

- Phiếu xuất chỉ duyệt được khi công trình **active** và có `contractNumber`.
  Vì vậy số hợp đồng là trường bắt buộc về nghiệp vụ ở màn công trình.
- Danh mục vật tư **không** cập nhật tồn kho hay dữ liệu tài chính.
- Lô hàng thuộc nghiệp vụ nhập kho, không lưu trong danh mục vật tư.

## Tự kiểm tra UI

1. Mở danh sách ở desktop (1440/1920px), tablet (768px), điện thoại (375px).
2. Thêm vật tư hợp lệ → kiểm tra xuất hiện trong danh sách, reload vẫn còn.
3. Thử mã trùng → BE trả `409 CODE_EXISTS`, hiển thị thông báo.
4. Sửa vật tư: mã bị khóa, tồn kho không đổi.
5. Ngừng sử dụng vật tư → biến mất khỏi danh sách chọn ở phiếu nhập.
6. Thêm công trình **có** số hợp đồng → tạo và duyệt được phiếu xuất gắn công trình.
7. Công trình **không** số hợp đồng → duyệt phiếu xuất phải bị chặn với `409 APPROVAL_CONTEXT_MISSING`.

## Kiểm tra kỹ thuật

- `npm run build`: PASS, còn cảnh báo bundle lớn hơn 500 kB.
- `npx tsc --noEmit`: PASS.
- `npx vitest run`: PASS (toàn bộ suite).
- Cần QA kiểm tra trực quan UI/responsive theo checklist trên trước khi nghiệm thu.
