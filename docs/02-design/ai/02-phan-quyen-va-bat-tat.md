# AI-02. Phân quyền và bật tắt

| Mục | Nội dung |
|---|---|
| Mã tài liệu | AI-02 |
| Phiên bản | 0.4 |
| Ngày | 19/11/2026 |
| Trạng thái | Đã triển khai GĐ1–GĐ4 + hỏi chung TẮT mặc định, khớp code hiện tại (runtime `gemini-3.5-flash-lite`) |

## 1. Ba lớp kiểm soát (đều ở backend, khớp `permission-gate.ts` + `ai-config-permission.ts`)

| Lớp | Cách kiểm tra thực tế |
|---|---|
| 1. Cửa vào | Mọi endpoint AI khai báo `@RequirePermissions(...)`: `chat/status/reports` cần `ai:use`; `settings/reindex` cần `user:manage` (hằng số `AI_CONFIG_PERMISSION`); `usage` cần `history:view` |
| 2. Quyền dữ liệu theo tool | `AI_TOOL_PERMISSIONS` trong `permission-gate.ts`: `search_knowledge` cần `ai:use`; `get_stock_balance/card` cần `stock:view`; `get_issued_by_project` cần `outbound:view`; `list_recent_transactions` cần `journal:view`; `list_stocktake_differences` cần `stocktake:manage`; `get_period_summary` cần đồng thời `stock:view` + `outbound:view`; `get_low_stock_alerts` cần `stock:view`; `list_reusable_recovered` cần `stock:view`; `search_audit` cần `history:view`. Kiểm tra trước khi đọc DB, không để mô hình tự quyết |
| 3. Công tắc | `AiSettingsService.get()` trả `enabled = AI_ENABLED && ai_settings.enabled`. Tắt ở bất kỳ tầng nào thì `chat/report` ném `403 AI_DISABLED`, `reindex/settings` vẫn cần quyền cấu hình |

Nguyên tắc: **quyền của Trợ lý không bao giờ vượt quyền người hỏi.** Ai xem được màn hình nào thì Trợ lý chỉ nói được dữ liệu của màn hình đó. Kế hoạch tool do quy tắc `tool-planner.ts` lập (ưu tiên thẻ kho > tồn kho > xuất theo công trình > nhật ký > chênh lệch > báo cáo kỳ), mô hình không được tự chọn tool.

## 2. Quyền hiện có trong `backend/prisma/seed.ts` (MATRIX thực tế)

| Quyền | Kế toán kho (`WAREHOUSE_ACCOUNTANT`) | Kế toán tổng hợp (`GENERAL_ACCOUNTANT`) | Giám đốc (`DIRECTOR`) | Kinh doanh (`SALES`) | Nhà cung cấp (`SUPPLIER`) |
|---|---|---|---|---|---|
| `ai:use` | Có | Có | **Không** | Không | Không |
| `stock:view` | Có | Có | Có | Không | Không |
| `outbound:view` | Có | Có | Có | Có | Không |
| `journal:view` | Có | Có | Không | Không | Không |
| `stocktake:manage` | Có | Có | Không | Không | Không |
| `report:export` | Có | Có | Có | Không | Không |
| `history:view` | Không | Có | Không | Không | Không |
| `user:manage` | Không | Có | Không | Không | Không |

Nguồn đối chiếu: `backend/prisma/seed.ts` (`PERMISSIONS` có `ai:use`; `MATRIX` như trên). Kế toán tổng hợp và Giám đốc đều có `outbound:approve`. Giám đốc không có `ai:use` nên hiện chưa mở được Trợ lý AI.

## 3. Ma trận tính năng AI theo vai trò

| Tính năng | Quyền cần | Kế toán kho | Kế toán tổng hợp | Giám đốc | Kinh doanh | Nhà cung cấp |
|---|---|---|---|---|---|---|
| Hỏi đáp tài liệu | `ai:use` | Có | Có | Có (*) | – | – |
| Hỏi tồn kho, thẻ kho | `ai:use`, `stock:view` | Có | Có | Có (*) | – | – |
| Vật tư đã xuất theo công trình | `ai:use`, `outbound:view` | Có | Có | Có (*) | – | – |
| Nhật ký giao dịch | `ai:use`, `journal:view` | Có | Có | – | – | – |
| Chênh lệch kiểm kê | `ai:use`, `stocktake:manage` | Có | Có | – | – | – |
| Tóm tắt và soạn báo cáo kỳ | `ai:use`, `stock:view`, `outbound:view` | Có | Có | Có (*) | – | – |
| Gợi ý nhập kho dưới ngưỡng BA | `ai:use`, `stock:view` | Có | Có | Có (*) | – | – |
| Gợi ý xuất kho thu hồi tái sử dụng | `ai:use`, `stock:view` | Có | Có | Có (*) | – | – |
| Tra cứu nhật ký hoạt động tạo lệnh | `ai:use`, `history:view` | – | Có | – | – | – |
| Bật tắt và cấu hình AI | `user:manage` (tạm) | – | Có | – | – | – |
| Xem thống kê sử dụng AI | `history:view` | – | Có | – | – | – |

(*) Giám đốc hiện **chưa** có quyền `ai:use` trong `seed.ts` (MATRIX của `DIRECTOR` chỉ có `outbound:view`, `outbound:approve`, `stock:view`, `report:export`). Muốn Giám đốc đọc báo cáo bằng AI thì phải sửa `authorization-matrix.md` và `MATRIX` trong `backend/prisma/seed.ts` trong một thay đổi riêng. Kể cả khi được cấp `ai:use`, Giám đốc vẫn không có `journal:view` và `stocktake:manage` nên Trợ lý không đọc nhật ký hay kiểm kê cho Giám đốc.

Lưu ý hai trang báo cáo (khớp code hiện tại):
- `/reports` (“Báo cáo nhập – xuất – tồn”, `StockReportPage.tsx`, quyền `stock:view`): đọc số THẬT từ `GET /stock-reports`, gom theo (kho × mã × lô × loại tồn), tách 3 nhóm vật tư / CCDC / thu hồi.
- `/ai-report` (“Báo cáo Mela AI beta nhập xuất tồn”, `AiReportPage.tsx`, route quyền `stock:view`): CODE TÍNH SỐ qua `GET /ai-report/inventory-summary|restock-suggestions|reuse-suggestions|activity-log|threshold-config` (+ `PUT /ai-report/threshold-config` cần `catalog:manage`); AI chỉ là nút “Diễn giải bằng AI” tùy chọn gọi `POST /ai/reports|/low-stock|/reusable` và vẫn cần `ai:use`. Người không có `ai:use` vẫn mở được trang, xem đủ số liệu code; chỉ nút AI báo thiếu quyền. Tab 2 fetch 1 lần 100 dòng rồi lọc KPI/từ khóa ở client (không reload, không nháy); ô lọc dùng class scoped `.ai-report-filter` cao 38px, input-inner trong suốt không viền (không dùng global `report-liquid-glass.css`).

## 4. Bật tắt chế độ AI (khớp `AiSettingsService` + `configuration.ts`)

| Tầng | Điều khiển | Ai chỉnh | Tác dụng thực tế |
|---|---|---|---|
| 1. Triển khai | Biến `AI_ENABLED` | Người quản trị máy chủ | Tắt cứng; khi `false` thì `effective.enabled=false` dù DB đang bật, orchestrator ném `403 AI_DISABLED` trước khi gọi Gemini hay tool |
| 2. Cài đặt hệ thống | Trang Thiết lập → Trợ lý AI, công tắc gạt `role="switch"` | Người có `user:manage` (hằng số duy nhất `AI_CONFIG_PERMISSION` trong `ai-config-permission.ts`) | Bật/tắt toàn công ty, hiệu lực ngay; `GET/PATCH /ai/settings` đều đòi `user:manage` |
| 3. Quyền theo vai trò | `ai:use` trong `seed.ts` | Nhóm duyệt thay đổi bảng | Ai không có `ai:use` thì không qua được cửa vào |

**Khi AI tắt:** nút Trợ lý AI trên thanh trên cùng ẩn (`Header.tsx` chỉ hiện khi `canUseAi && aiReady`); `POST /ai/chat` và `POST /ai/reports` trả `403 AI_DISABLED`; không gọi Gemini; nghiệp vụ kho không đổi. **Mặc định là tắt** (`AI_ENABLED=false` trong `.env.example`, `ai_settings.enabled=false`).

| Cài đặt (bảng `ai_settings`, id `singleton`) | Ý nghĩa | Mặc định thực tế |
|---|---|---|
| `enabled` | Công tắc chung (AND với `AI_ENABLED`) | `false` |
| `docsOnlyMode` | Chỉ trả lời từ tài liệu, bỏ qua `planDataTools` (không gọi tool dữ liệu) | `false` |
| `dailyLimitPerUser` | Số lượt (chat + report) tối đa mỗi người mỗi ngày (`AI_DAILY_LIMIT_PER_USER`) | `50` |
| `dailyTokenBudget` | Trần token vào+ra mỗi ngày toàn hệ thống (`AI_DAILY_TOKEN_BUDGET`) | `500000` |
| `model` | Tên model Gemini (`GEMINI_MODEL`), mặc định `gemini-3.5-flash-lite` | `gemini-3.5-flash-lite` |

Mọi thay đổi cài đặt đều ghi một dòng `ai_setting_audits` (`actorId`, `before`, `after` — bảng `AiSettingAudit`).

## 5. Quyết định đã chốt (ngày 11/11/2026)

1. Giám đốc chưa được cấp `ai:use` (giữ nguyên `seed.ts` hiện tại; muốn cấp thì làm thay đổi riêng).
2. Bật/tắt AI dùng `user:manage` (hằng số `AI_CONFIG_PERMISSION`), chưa tạo quyền riêng `ai:manage`.
