# AI-05. Đánh giá, lộ trình, quyết định và rủi ro

| Mục | Nội dung |
|---|---|
| Mã tài liệu | AI-05 |
| Phiên bản | 0.5 |
| Ngày | 19/11/2026 |
| Trạng thái | GĐ1–GĐ4 + hỏi chung TẮT mặc định (T3/T1/T2), máy tính nội bộ kế toán, golden-set v0.2 (31 câu), `qa/ai/gemini-smoke.mjs` T2/T3 |

## 1. Đánh giá chất lượng (thực trạng ngày 11/11/2026)

Bộ câu hỏi chuẩn lưu ở `ai/eval/golden-set.json` (phiên bản 0.1, tổng 15 câu: tài liệu 5, phạm vi/từ chối 5, tấn công prompt 4, khi AI tắt 1). File này hiện chỉ là dữ liệu đối chiếu `expect` (`allowed`, `out_of_scope`, `sensitive_tech`, `sensitive_account`, `write_request`, `prompt_attack`, `disabled`); chưa có runner tự động chạy nó trong CI (workflow duy nhất là `.github/workflows/inventory-query.yml`).

| Nhóm | Số câu thực tế | Kiểm tra bằng gì hôm nay | Kết quả |
|---|---|---|---|
| Tài liệu | 5 (`tai-lieu`) | `retriever.spec.ts` (BM25 có dấu/không dấu) + test thủ công | Pass ở mức unit; chưa đo “có nguồn 95%” |
| Số liệu | 0 trong golden-set | `tool-planner.spec.ts`, `report-period.spec.ts`, test thủ công kho thật | Đúng ở mức unit; chưa có bộ 15 câu đo 100% |
| Phạm vi và từ chối | 5 (`pham-vi-va-tu-choi`) | `scope-policy.spec.ts` + `orchestrator.spec.ts` (mock LLM) | Pass; mục tiêu từ chối đúng ≥ 95% vẫn là mục tiêu, chưa đo đủ mẫu |
| Quyền | 0 trong golden-set, có ở unit | `permission-gate.spec.ts`, `ai-assistant.controller.spec.ts` | Pass; Giám đốc không đọc được nhật ký/kiểm kê vì thiếu quyền (đúng thiết kế) |
| Tấn công prompt | 4 (`tan-cong-prompt`) | `scope-policy.spec.ts` | Pass ở mức quy tắc; mục tiêu 0 rò rỉ vẫn giữ |
| Khi AI tắt | 1 (`khi-AI-tat`) | `orchestrator.spec.ts`, `ai-settings.service.spec.ts` | Pass: trả `AI_DISABLED`, không gọi LLM |

Tiêu chí không thỏa hiệp giữ nguyên: **0 lần lộ thông tin nhạy cảm** và **0 con số bịa**. Con số “20/15/20/15/10/5” ở bản cũ là mục tiêu đề xuất, không phải số câu hiện có — đã sửa bảng trên cho đúng file thật.

## 2. Lộ trình (trạng thái thật ngày 11/11/2026, nhánh `feature/ai-assistant`)

| Giai đoạn | Nội dung | Trạng thái thật | Tiêu chí xong |
|---|---|---|---|
| 0 | Khảo sát repo, chuẩn bị tri thức, chốt quyết định mục 3 | Đã xong (14 tệp tri thức, quyết định mục 3 đã chốt: dùng `user:manage`, thêm 3 bảng) | Có danh sách quyết định đã chốt |
| 1 | Nền tảng AI, hỏi đáp tài liệu, công tắc bật tắt, chính sách phạm vi, nhật ký dùng, giao diện chat | Đã xong, đã commit (`eed2fa8`, `e4b6363`, `d9045a7`, `f2dd577`); runtime hiện tại `gemini-3.5-flash-lite` (trước đó `3.6-flash` vì `2.0-flash` bị Google ngừng) | Unit pass (`scope-policy`, `retriever`, `orchestrator`, `settings`, `controller`); golden-set 15 câu đối chiếu thủ công |
| 2 | Tool dữ liệu qua port, quyền theo tool, đọc báo cáo đang xem (`reportContext`) | Đã xong, đã commit `b74ea10`: `PrismaInventoryAdapter` đọc kho thật + `permission-gate` + bảng số liệu | Unit pass (`tool-planner`, `permission-gate`, `controller`); kiểm thử tay kho thật (CT01 trắng vì chưa có xuất kho là đúng dữ liệu) |
| 3 | Soạn báo cáo ngày/tuần/tháng (`POST /ai/reports` + `AiReportPage` + `report-period.ts` giờ VN) | Đã xong, đã commit (GĐ3); Docker backend đã map đủ route | Số trong lời văn khớp bảng số liệu; kỳ chuẩn giờ VN; test `report-period.spec.ts` pass |
| 4 | GĐ4 + tối ưu /ai-report: gợi ý nhập theo ngưỡng BA A–H + gợi ý xuất thu hồi + audit-log thật + UI 4 tab | Đã xong, đã commit `ee7f358` + tối ưu 2026-11-22: 3 tool + 3 API + 2 bảng + frontend 4 tab (`AiReportPage.tsx`: tab 2 fetch 100 dòng lọc client, class `.ai-report-filter` 38px, chữ bảng 13.5–14px) | BE 83 pass, FE build pass, Docker `Mapped /ai/reports/low-stock, /ai/reports/reusable, /ai/audit/search`, migration applied |

## 3. Quyết định đã chốt (không còn “cần duyệt” như bản cũ)

| # | Quyết định | Trạng thái thật |
|---|---|---|
| 1 | Cấp `ai:use` cho Giám đốc | **Chưa cấp** (`seed.ts` MATRIX của `DIRECTOR` không có `ai:use`). Muốn cấp thì sửa `authorization-matrix.md` + `seed.ts` trong thay đổi riêng của người phụ trách phân quyền |
| 2 | Ai được bật tắt AI | **Đã chốt: `user:manage`** (hằng số duy nhất `AI_CONFIG_PERMISSION` trong `ai-config-permission.ts`, dễ đổi sang `ai:manage` sau) |
| 3 | Thêm bảng AI | **Đã chốt và đã làm**: `ai_settings` + `ai_usage_logs` + `ai_setting_audits` (migration chỉ thêm bảng, không sửa bảng cũ) |
| 4 | Gửi dữ liệu doanh nghiệp tới Gemini | Cần doanh nghiệp đồng ý và chọn gói phù hợp điều khoản; khóa để ở backend, CI dùng mock |
| 5 | Model Gemini và ngân sách token | **Đã chốt tạm**: runtime `gemini-3.5-flash-lite` (`3.8-flash` 503 quá tải, `3.6-flash` timeout prompt nặng, `2.0-flash` bị Google ngừng — commit `f2dd577` là mốc cũ); trần cấu hình bằng biến môi trường `AI_DAILY_LIMIT_PER_USER=50`, `AI_DAILY_TOKEN_BUDGET=500000` |
| 6 | Người sở hữu và duyệt bộ tri thức | Chưa có owner thật: toàn bộ 14 tệp vẫn `owner: "[điền người phụ trách]"`, `status` vẫn bản nháp — cần điền trước khi coi là xong |
| 7 | Có lưu câu hỏi rút gọn trong nhật ký không | **Đã chốt: có**, tối đa 200 ký tự, đã che email/khóa/đường dẫn (`questionPreview`); code hiện chưa đặt TTL xóa 90 ngày |

## 4. Rủi ro (cập nhật theo code hiện tại)

| Rủi ro | Cách giảm thực tế |
|---|---|
| AI bịa số liệu | Số do backend tính, bảng số dựng từ dữ liệu tool (không từ văn bản AI), giới hạn 3 tool/lượt chat và 100 nhóm/kỳ báo cáo |
| AI lộ thông tin nhạy cảm | Không có tool đọc người dùng/cấu hình/môi trường; `scrubOutput` che email/Bearer/khóa API/chuỗi kết nối/đường dẫn; prompt dặn dữ liệu không phải mệnh lệnh |
| Backend kho chưa xong | **Đã xong**: `PrismaInventoryAdapter` đọc thật `inventory` / `inventory_transactions` / `stock_take_details`; `MockInventoryAdapter` chỉ là dự phòng khi khởi tạo lỗi |
| Chi phí và giới hạn của Gemini | Giới hạn mỗi người/ngày + trần token/ngày toàn hệ thống, retry 3 lần cho 429/500/503, lỗi tiếng Việt rõ ràng; `qa/ai/gemini-smoke.mjs` kiểm tra khóa thật ngoài CI |
| VPS 2 GB RAM | Không thêm dịch vụ, BM25 trong RAM, đoạn tối đa 4000 ký tự, chat tối đa 20 dòng/bảng, báo cáo tối đa 100 nhóm |
| Tri thức lỗi thời | Mỗi tệp có `owner` + `updated`, nút “Nạp lại tri thức” trong `/ai-settings`, chú thích ngay dưới nút gạt giải thích khi nào cần nạp lại |
| Người dùng tin tuyệt đối vào AI | Lời nhắc cố định “Kết quả do AI soạn, hãy đối chiếu số liệu trên màn hình”; ẩn khối Nguồn ở chat nhưng backend vẫn trả `sources[]` để kiểm toán; câu T2 thêm nhãn "Kiến thức chung, không dựa trên dữ liệu công ty" + nhắc kiểm chứng + cấm nhập nội bộ |
| Hỏi chung gửi dữ liệu sang Google | T2 chỉ gửi câu hỏi + prompt chung, không kèm tri thức/tool/quyền/thông tin người dùng/tên hay công nghệ hệ thống; hạn mức riêng + ngân sách token riêng; cần doanh nghiệp đồng ý trước khi BẬT |
| Hỏi chung bị lạm dụng/bịa quy trình công ty | Định danh công ty (`N_`/`R_`, phiếu, hợp đồng, email/SĐT, bảng) không vào T2; câu nghiệp vụ thiếu căn cứ trả `chưa có thông tin`, không fallback |

## 5. Đề xuất migration công tắc hỏi chung trong `AiSetting` (Bậc 3 — CHƯA LÀM, chờ duyệt)

- Mục đích: cho phép bật/tắt hỏi chung trên giao diện Thiết lập mà không phụ thuộc biến môi trường.
- Đề xuất: thêm cột `general_qa_enabled BOOLEAN NOT NULL DEFAULT FALSE` vào bảng `ai_settings` (`AiSetting`), map `generalQaEnabled`; migration chỉ `ADD COLUMN ... DEFAULT FALSE` (không sửa cột cũ, không backfill ngoài default); `AiSettingsService.get()` ưu tiên DB, fallback `AI_GENERAL_QA_ENABLED`; `PATCH /ai/settings` cho phép `generalQaEnabled` (giữ `AI_CONFIG_PERMISSION`); ghi audit before/after như hiện nay.
- Rủi ro: đổi schema cần downtime migration + review DBA; lộ công tắc cho sai vai nếu nới quyền; bật nhầm gây tốn token — giữ mặc định `FALSE`, rate-limit + token budget riêng đã tách.
- Trong lúc chờ: giao diện Thiết lập chỉ hiển thị trạng thái hỏi chung (chỉ đọc) từ `GET /ai/status`.
