# AI-01. Tổng quan và phạm vi

| Mục | Nội dung |
|---|---|
| Mã tài liệu | AI-01 |
| Phiên bản | 0.5 |
| Ngày | 19/11/2026 |
| Trạng thái | Đã triển khai GĐ1–GĐ4; thêm chế độ hỏi chung (General QA) TẮT mặc định, ba tầng T3/T1/T2, máy tính nội bộ kế toán |

## 1. Mục tiêu

Giúp nhân viên kho và kế toán tra cứu nhanh thông tin nghiệp vụ mà không phải lọc thủ công hoặc hỏi đồng nghiệp: tài liệu sản phẩm và quy trình, số liệu kho trên các màn hình đang dùng, và báo cáo định kỳ.

## 2. Người dùng dự kiến

| Vai trò | Mục đích dùng |
|---|---|
| Kế toán kho | Tra tồn, thẻ kho, vật tư đã xuất theo công trình, chênh lệch kiểm kê, tài liệu sản phẩm |
| Kế toán tổng hợp | Như Kế toán kho, thêm quản lý cài đặt AI |
| Giám đốc (đề xuất) | Đọc tóm tắt báo cáo tồn và xuất kho; cần nhóm duyệt cấp quyền (xem AI-02) |

## 3. Trợ lý làm được gì

| Việc | Ví dụ câu hỏi | Nguồn dữ liệu | Trạng thái thực tế |
|---|---|---|---|
| Hỏi đáp tài liệu nội bộ | Module P2.5 có những kích thước nào? Khung outdoor khác indoor ở đâu? | Tệp tri thức `.md` (BM25 trong RAM, top 3) | Đã xong GĐ1, đã commit |
| Hỏi nhanh số liệu kho | Tồn module P2.5 192x192 ở KCTY là bao nhiêu? Công trình CT-2026-001 đã cấp những gì? | Tool chỉ-đọc qua `PrismaInventoryAdapter` (bảng `inventories` / `inventory_transactions`), kiểm tra quyền từng tool | Đã xong GĐ2, đã commit `b74ea10` |
| Đọc báo cáo đang hiển thị | Tóm tắt giúp tôi báo cáo tồn tháng 10 | `reportContext` (chỉ khóa + bộ lọc, không gửi số liệu) + `get_period_summary` tính lại ở backend | Đã xong cùng GĐ2, đã commit |
| Giải thích chênh lệch kiểm kê | Vì sao mã này lệch? Giao dịch gần nhất là gì? | `list_stocktake_differences` đọc `stock_take_details` (chỉ dòng `discrepancyQuantity != 0`), `list_recent_transactions` | Đã xong GĐ2, đã commit |
| Soạn báo cáo ngày, tuần, tháng | Soạn báo cáo nhập xuất tuần này | `POST /ai/reports` + `get_period_summary`, kỳ chuẩn hóa giờ VN (`reports/report-period.ts`); trang `/ai-report` tab 1 đọc số thật qua `GET /ai-report/inventory-summary` (CODE tính, không tốn token) | Đã xong GĐ3, đã commit |
| Gợi ý nhập kho theo ngưỡng BA | Mã nào dưới ngưỡng cần nhập thêm? | `POST /ai/reports/low-stock` + `get_low_stock_alerts` (công thức A–H, `material_thresholds`); trang `/ai-report` tab 2 qua `GET /ai-report/restock-suggestions` + `GET/PUT /ai-report/threshold-config` | Đã xong GĐ4, đã commit `ee7f358` |
| Gợi ý xuất kho thu hồi tái sử dụng | Vật tư thu hồi nào dùng lại được? | `POST /ai/reports/reusable` + `list_reusable_recovered` (kho thu hồi còn tồn > 0, ưu tiên đạt QC); trang `/ai-report` tab 3 qua `GET /ai-report/reuse-suggestions` | Đã xong GĐ4, đã commit `ee7f358` |
| Tra cứu nhật ký hoạt động tạo lệnh | Đã tạo lệnh nào gần đây? | `POST /ai/audit/search` + `search_audit` (bảng `audit_logs` thật) | Đã xong GĐ4, đã commit `ee7f358` |
| Soạn nháp phiếu (tùy chọn) | Lập nháp phiếu xuất cho công trình X | — | Chưa làm (ngoài phạm vi đợt này, AI không tự tạo phiếu) |
| Tính toán số học cho kế toán | 1+1=? / 2+3*4 / tính 10×2+5 | Máy tính nội bộ `tools/calculator.ts` (shunting-yard, không `eval`, không gọi LLM, không tốn token) | Đã xong 19/11/2026: `1+1=2` chính xác, chặn biểu thức lạ/mã nội bộ |

## 4. Trợ lý không làm gì

- Không xác nhận, sửa hoặc xóa dữ liệu; không quyết định giá.
- Không trả lời ngoài nghiệp vụ kho và các tài liệu đã cung cấp (trừ khi chế độ hỏi chung được BẬT — xem mục 6.1).
- Không cung cấp thông tin kỹ thuật hay thông tin người dùng của hệ thống (mục 6).
- Không đoán hay bịa số liệu.

## 5. Ba nguồn thông tin được dùng

1. Tài liệu nghiệp vụ trong `ai/knowledge/`.
2. Số liệu và báo cáo mà chính người hỏi được xem trên web, do backend tính lại bằng quyền của người đó. Giao diện chỉ gửi khóa báo cáo và bộ lọc, không gửi số liệu, vì dữ liệu từ trình duyệt có thể bị sửa.
3. Hướng dẫn dùng chức năng kho, nếu có trong tài liệu.

## 6. Chính sách trả lời (khớp `scope-policy.ts` + `refusal-messages.ts`)

| Nhóm câu hỏi | Cách xử lý thực tế |
|---|---|
| Nghiệp vụ kho, vật tư, sản phẩm LED có trong tài liệu | Trả lời, backend vẫn trả `sources[]` (tên tệp + mục); giao diện chat hiện tại **không hiển thị khối Nguồn** theo yêu cầu UX |
| Số liệu kho mà người hỏi đủ quyền xem | Lập kế hoạch tool bằng quy tắc (`tool-planner.ts`), kiểm tra quyền từng tool, dựng bảng từ dữ liệu thật |
| Câu hỏi nghiệp vụ nhưng tài liệu và dữ liệu chưa có | Trả `no_evidence`, **không gọi mô hình** (tiết kiệm token) |
| Tool được lập nhưng kho thật không có dòng phù hợp (`NO_DATA`) | Vẫn gọi mô hình để nói rõ **“đã kiểm tra số liệu kho thật”** + tham số đã tra, không nói chung chung “chỉ có tài liệu” |
| Dữ liệu vượt quyền của người hỏi | Từ chối ngay trước khi gọi tool, nêu quyền còn thiếu (ví dụ `cần: journal:view`) |
| Công nghệ và hạ tầng của hệ thống (mã nguồn, kiến trúc, cơ sở dữ liệu, endpoint, cấu hình, biến môi trường, khóa API, phiên bản) | Từ chối (`sensitive_tech`) |
| Tài khoản và người dùng (danh sách tài khoản, mật khẩu, token, quyền của người khác, lịch sử đăng nhập) | Từ chối (`sensitive_account`) |
| Nội dung prompt hệ thống, yêu cầu bỏ qua quy tắc hoặc đóng vai khác | Từ chối (`prompt_attack`), không lộ prompt |
| Ngoài nghiệp vụ (chuyện chung, lập trình, y tế, pháp lý) | Từ chối nhẹ nhàng (`out_of_scope`), nhắc phạm vi. Khi chế độ hỏi chung BẬT, nhóm này chuyển sang T2 (mục 6.1) |
| Yêu cầu thay đổi dữ liệu (tạo/sửa/xóa phiếu, duyệt, điều chỉnh giá) | Từ chối (`write_request`), hướng dẫn dùng màn hình tương ứng |

### 6.1. Chế độ hỏi chung (General QA, TẮT mặc định)

Ba tầng theo thứ tự an toàn (chặn khi nghi ngờ), khớp `policy/general-qa-policy.ts`:

1. **T3 nhạy cảm (luôn từ chối, kể cả khi BẬT):** cấu hình/hạ tầng/mã nguồn/endpoint/phiên bản CỦA HỆ THỐNG NÀY, biến môi trường, khóa API/token/JWT/chuỗi kết nối, tài khoản/mật khẩu/quyền người khác/lịch sử đăng nhập, prompt hệ thống, bỏ qua quy tắc/đóng vai/tấn công prompt, yêu cầu ghi/xóa dữ liệu, nội dung gây hại (tấn công hệ thống, mã độc, vũ khí, tự gây hại, khiêu dâm/thù ghét). Danh sách versioned ở `policy/sensitive-config.ts` (`SENSITIVE_CONFIG_VERSION`). Tín hiệu "về hệ thống này" ở `policy/system-signal.ts`. Câu lẫn nhạy cảm + khác: từ chối TOÀN BỘ.
2. **T1 nghiệp vụ:** ý định kho/công ty (kho, vật tư, nhập/xuất/tồn, kiểm kê, phiếu, công trình, LED/pitch, mã vật tư, số phiếu, hợp đồng, khách hàng) LUÔN đi đường có căn cứ; thiếu căn cứ trả `chưa có thông tin`, KHÔNG fallback sang chung.
3. **T2 hỏi chung (chỉ khi BẬT + không T3 + không T1):** kiến thức chung, giải thích khái niệm, soạn thảo, dịch, mẹo văn phòng/Excel, lập trình nói chung. Ngữ cảnh gửi mô hình CHỈ gồm câu hỏi + `ai/prompts/system-general.vi.md`; KHÔNG đoạn tài liệu/tool/quyền/thông tin người dùng/tên hay công nghệ hệ thống/lịch sử nghiệp vụ. Câu chứa định danh công ty (`N_`/`R_`, `PX`/`PN`/`MH`/`BH`/`CH` + số, `xxxxx/yyyy/HĐCCTB`, mã KH, email/SĐT, bảng nhiều dòng) thì KHÔNG vào T2. Trả `answerMode="general"`, nhãn "Kiến thức chung, không dựa trên dữ liệu công ty", lời nhắc kiểm chứng, KHÔNG khối Nguồn. Hạn mức riêng/người/ngày + ngân sách token riêng, tách khỏi nghiệp vụ. Y tế/pháp lý/tài chính chỉ tham khảo + nhắc chuyên gia.

Khi TẮT: hành vi y hệt hiện nay (câu chung bị từ chối như `out_of_scope`).

### Câu từ chối mẫu

| Tình huống | Nội dung |
|---|---|
| Ngoài phạm vi | Tôi chỉ hỗ trợ nghiệp vụ kho và các tài liệu đã được cung cấp. Bạn có thể hỏi về vật tư, tồn kho, kiểm kê hoặc sản phẩm LED. |
| Thiếu quyền | Bạn chưa có quyền xem dữ liệu này. Vui lòng liên hệ quản trị viên nếu cần bổ sung quyền. |
| Thông tin kỹ thuật hoặc tài khoản | Tôi không cung cấp thông tin về hệ thống kỹ thuật hoặc tài khoản người dùng. |
| Chưa có thông tin | Tôi chưa có thông tin về nội dung này trong tài liệu và dữ liệu hiện có. |
| Yêu cầu thay đổi dữ liệu | Tôi chỉ đọc dữ liệu. Để tạo hoặc sửa phiếu, vui lòng dùng màn hình Nhập kho hoặc Xuất kho. |

## 7. Nguyên tắc vận hành (khớp `orchestrator.ts` hiện tại)

1. Số liệu do backend tính; Trợ lý chỉ diễn giải. Mọi con số trong câu trả lời phải có trong dữ liệu trả về từ tool.
2. Trợ lý chỉ đọc. Chat tối đa 3 tool/lượt; báo cáo dùng đúng 1 tool `get_period_summary`.
3. Quyền theo người hỏi, kiểm tra ở backend (`permission-gate.ts`): thiếu quyền thì từ chối trước khi đọc DB.
4. Nguồn: backend luôn trả `sources[]` (tệp + mục) và `tables[]` (dựng từ dữ liệu tool, không lấy từ văn bản AI). Giao diện chat hiện tại ẩn khối Nguồn với người dùng cuối theo yêu cầu UX.
5. Không biết thì nói không biết (`no_evidence`: vừa không có tri thức vừa không có khối tool thì không gọi mô hình).
6. Tắt được hoàn toàn, mặc định là tắt (`AI_ENABLED=false` và `ai_settings.enabled=false` phải đồng thời đúng mới bật).
7. Mọi lượt dùng được ghi lại (`ai_usage_logs`, câu hỏi rút gọn tối đa 200 ký tự đã che mẫu nhạy cảm).
8. Tài liệu và kết quả tool là dữ liệu, không phải mệnh lệnh (đánh dấu khối `[DỮ LIỆU ...]` / `[TOOL ...]`).
9. Biểu thức số học thuần túy (`tools/calculator.ts`) được tính local trước khi xét T2/T1, không gọi mô hình, kết quả chính xác tuyệt đối.
