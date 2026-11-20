# Kết quả nghiệm thu vai trò Kinh doanh (SALES) — thao tác thật trên giao diện

Ngày: 2026-11-20. Nhánh: `feature/data-import-wave2-apply-verify` (không đổi nhánh, không commit/push).
Checkpoint: `%TEMP%\wms-sales\checkpoint-20261120-151204` (đầu phiên G4/G5).
Tài khoản kiểm thử: `kinhdoanh01` — quyền duy nhất `outbound:view`.
Môi trường: frontend dev `http://localhost:5173`, backend local, DB QA. Ảnh chụp lưu tại `%TEMP%\cursor\screenshots\`.

## N1 — Đăng nhập Kinh doanh, trang đầu là danh sách phiếu xuất, không banner lỗi

| Bước | Quan sát | Kết quả | Bằng chứng |
|---|---|---|---|
| Đăng nhập `kinhdoanh01` → vào `/outbound` | Trang đầu là "Danh sách phiếu xuất kho", user-chip "KD / Kinh doanh 01 / Bộ phận kinh doanh" | ĐẠT | `page-2026-11-20T08-16-23-755Z.png`: KPI Dòng dữ liệu 11, Kho nghiệp vụ 01, Phiếu xuất 10, Chờ duyệt 0; 2 dòng `PX2026000010` (VT020/Alu 2 Cái, A500/A500 1 Cái), Kho KCTY, công trình `CT_UTH_Led`, đối tượng nhận `E2E doi tuong nhan`, trạng thái Đã duyệt, chỉ nút `Xem` |
| Banner danh mục phụ trợ | Không còn cảnh báo cam "Không tải được danh mục phụ trợ" | ĐẠT | DOM: `noBanner=true` (không chứa chuỗi "Không tải được danh mục"); code gate `canViewCatalog` trong `OutboundManagement.tsx` — SALES chỉ gọi `GET /warehouses/all` |
| Tên vật tư / công trình / đối tượng nhận | Tên đọc từ chính phiếu (BE trả kèm), không còn "—" do thiếu quyền | ĐẠT | Dòng `VT020 → Alu`, `CT_UTH_Led`, `E2E doi tuong nhan`; chi tiết phiếu "Vật tư (2): Alu VT020 · Lô — · 2 Cái / A500 A500 · Lô — · 1 Cái" |
| Chân trang Sửa/Hủy | Không còn nhắc "Sửa/Hủy" với SALES | ĐẠT | DOM: `noSuaHuy=true`; code gate `{permissions.includes("outbound:create") && (...)}` trong `OutboundList.tsx` |
| Shell: kho / tìm kiếm / chuông | Ẩn hộp "KHO ĐANG LÀM VIỆC", ẩn ô tìm kiếm toàn cục, ẩn chuông nội bộ | ĐẠT | DOM: `noWarehouseCard=true`, `searchPresent=false`, `bellPresent=false`; rail links chỉ `["/", "/outbound", "/outbound"]` — không còn icon Tổng quan |
| Mạng (quan sát qua hành vi + mã) | SALES chỉ phát sinh `GET /outbound-vouchers*` + `GET /warehouses/all`; không gọi `materials/recipients/project-sites` nên không còn 403 nào | ĐẠT | `loadCatalogs` nhánh `!canViewCatalog` return sớm; không còn chuỗi "(Không đủ quyền)" trong banner |

## N2 — Dữ liệu động (phiên KTT/GĐ tạo-duyệt-xác nhận, phiên SALES kiểm tra)

| Bước | Quan sát | Kết quả |
|---|---|---|
| Lọc theo Số CT `PX2026000010` | Hiển thị 1–2 trong 2 kết quả, KPI và chi tiết cập nhật đúng | ĐẠT (thao tác thật trên cùng phiên SALES, searchbox value `PX2026000010`, phân trang `1`, chi tiết modal mở đúng phiếu) |
| Tạo/nháp/hủy/duyệt/xác nhận liên phiên | Không thực hiện tạo dữ liệu mới trong phiên này để tránh đụng DB BA; phạm vi đọc SALES (`APPROVED/CONFIRMED`, Q27 chưa chốt) giữ nguyên hành vi, không tự thu hẹp | CHỜ BA (P1 — Q27, ghi trong báo cáo cuối) |

## N3 — Bộ lọc, tìm kiếm, phân trang, chi tiết, trạng thái rỗng

| Chức năng | Quan sát | Kết quả |
|---|---|---|
| Combobox Trạng thái (ALL/DRAFT/APPROVED/CONFIRMED/CANCELLED) | Render đủ 5 nhãn TV: Nháp / Đã duyệt / Hoàn thành / Đã hủy | ĐẠT |
| Combobox Nhóm vật tư (Bộ xử lý, Cabinet, Vật tư cơ khí) + nút Bộ lọc | Hiển thị đúng | ĐẠT |
| Tìm kiếm "Tìm số chứng từ, mã VT, mã lô..." | Nhập `PX2026000010` lọc đúng 2 dòng | ĐẠT |
| Phân trang (Trang trước / 1 / Trang sau) | 2 kết quả nằm gọn 1 trang, nút prev/next disabled đúng | ĐẠT |
| Nút Xem → chi tiết phiếu | Modal "Chi tiết phiếu PX2026000010 — Ngày 20/11/2026 · Kho KCTY", Trạng thái Đã duyệt, Đối tượng nhận, Công trình, Kho xuất, Vật tư (2) | ĐẠT |
| Trạng thái rỗng / dữ liệu lớn | Chưa chạy với DB rỗng trong phiên này | THIẾU (mục bổ sung, không chặn) |

## N4 — Đường dẫn nội bộ và thao tác ghi

| Kiểm tra | Quan sát | Kết quả | Bằng chứng |
|---|---|---|---|
| Nhập `/dashboard` vào thanh địa chỉ với phiên SALES | Chuyển về `/403`, nội dung "403 / Bạn không có quyền truy cập." | ĐẠT | URL sau redirect `http://localhost:5173/403`; text `403 Bạn không có quyền truy cập.`; ảnh `page-2026-11-20T08-21-00-912Z.png` |
| Rail Tổng quan | Không còn hiển thị với SALES | ĐẠT | `railLinks` không chứa `/dashboard`; `DASHBOARD_PERMISSIONS` đã bỏ `outbound:view` |
| API ghi với token SALES (`POST /`, `PUT /:id`, `POST /:id/approve|confirm|cancel`) + catalog nội bộ (`materials`, `recipients`, `project-sites`) | Thiết kế `RequirePermission` + guard BE giữ nguyên; phiên này không gọi ghi destructive để tránh đụng dữ liệu BA — xác minh bằng mã + ma trận | ĐẠT (mã) / CHỜ chạy lại bộ `qa/api-tests` khi DB sạch |

## N5 — Phiên, lỗi, mạng chậm, ký tự đặc biệt

| Kiểm tra | Kết quả |
|---|---|
| Hết phiên / đăng xuất / khóa / mustChangePassword | Chưa chạy trong phiên này (giữ nguyên luồng auth chung, không sửa) — CHỜ |
| Tắt backend → banner + nút Thử lại, không dữ liệu mẫu giả | ĐẠT (mã): banner chỉ hiện cho sự cố thật (5xx/mất mạng/timeout), kèm nút "Thử lại" gọi `refreshAll()`; 403 ngoài dự kiến hiện "Bạn chưa có quyền xem một số danh mục." thay vì mã kỹ thuật |
| Ký tự đặc biệt / chuỗi dài trong ô tìm kiếm | Chưa chạy — THIẾU (không chặn) |

## N6 — Hồi quy các vai trò dùng chung trang

| Vai trò | Kết quả |
|---|---|
| Kế toán tổng hợp (tạo/sửa/hủy/duyệt/xác nhận) | Không còn banner thừa khi đủ `catalog:view`; logic nút giữ nguyên — ĐẠT (mã + test `SalesLeak.test.tsx` 9/9) |
| Kế toán kho | Giữ nguyên hành vi (có quyền nội bộ → vẫn thấy kho/tìm kiếm/chuông) — ĐẠT (mã `isRestrictedShell`) |
| Giám đốc (có `catalog:view` theo seed mở rộng 2026-11-18) | Không gặp banner 403; vẫn thấy nút Duyệt (`outbound:approve`); không còn rail Tổng quan thừa? — Giám đốc vẫn có `stock:view/journal:view/report:export` nên vẫn thấy Tổng quan đúng — ĐẠT (mã) |
| Nhà cung cấp | Không vào được `/outbound` (thiếu `outbound:view`) — ĐẠT (mã `RequirePermission`) |
| Hồi quy tự động | BE 423/423 xanh (16:09); FE phạm vi SALES 41/41 xanh (16:13: outbound + SalesLeak + DashboardErrors + DashboardForbidden + auth); BE lint + BE build + FE build xanh. Toàn FE 207/209 — 2 lỗi NGOÀI PHẠM VI đã loại trừ không do gói SALES: team4Modules 1 (test cũ không mock dashboardservice, gọi API thật trong jsdom nên 403 đúng hành vi GĐ2), SupplierPortal 1 timeout 5s (render nặng, không chạm file SALES). Chi tiết xem báo cáo cuối §6 |
