# AI-03. Kiến trúc, API và dữ liệu

| Mục | Nội dung |
|---|---|
| Mã tài liệu | AI-03 |
| Phiên bản | 0.1 |
| Ngày | 10/11/2026 |
| Trạng thái | Bản nháp, chờ nhóm duyệt |

## 1. Kiến trúc tổng thể

```mermaid
flowchart TB
    FE[Frontend: khung chat và trang báo cáo AI]
    API[AiAssistantController: /api/v1/ai]
    G[Guard toàn cục: JWT, quyền ai:use, giới hạn tốc độ]
    SW[Công tắc AI bật tắt]
    ORCH[Orchestrator: ghép ngữ cảnh, gọi mô hình, vòng lặp tool]
    RAG[Knowledge retriever: tìm trong ai/knowledge]
    TOOLS[Tool registry: kiểm tra quyền từng tool]
    PORT[Ports đọc dữ liệu kho: mock trước, service thật sau]
    LLM[LlmClient: Gemini API]
    LOG[AiUsageLog và AuditLog]
    DB[(PostgreSQL)]
    FE --> API --> G --> SW --> ORCH
    ORCH --> RAG
    ORCH --> TOOLS --> PORT --> DB
    ORCH --> LLM
    ORCH --> LOG --> DB
```

Lựa chọn chính:

- **Không tách dịch vụ AI riêng.** VPS dự kiến 2 vCPU, 2 GB RAM không dư để thêm container, và tách riêng buộc phải làm lại xác thực, phân quyền, triển khai.
- **Gọi Gemini qua REST từ backend**, khóa chỉ nằm ở backend. Giao diện `LlmClient` cho phép đổi nhà cung cấp hoặc dùng bản giả lập khi kiểm thử; CI không gọi Gemini thật.
- **Dữ liệu kho đi qua ports chỉ-đọc.** Backend kho chưa xong thì dùng adapter dữ liệu giả; khi xong chỉ thay adapter thật, không sửa phần AI.
- **Tìm kiếm tri thức giai đoạn 1:** tìm theo từ khóa (BM25 hoặc tương đương) trên các đoạn chia theo tiêu đề, chuẩn hóa dấu tiếng Việt. Kho tài liệu chỉ vài chục tệp nên chưa cần pgvector hay đổi image PostgreSQL.

## 2. Cấu trúc thư mục

```text
toantrung-wms/
  ai/                              tri thức, prompt, bộ kiểm thử (không phải mã chạy)
    knowledge/  prompts/  eval/
  backend/src/modules/ai-assistant/
    ai-assistant.module.ts
    api/            controller, dto (mỏng, không chứa logic)
    core/           orchestrator: ghép ngữ cảnh, vòng lặp tool, giới hạn bước
    policy/         scope-policy, input-guard, output-guard,
                    permission-gate, refusal-messages
    llm/            llm-client (interface), gemini-client, mock-llm-client
    knowledge/      loader, chunker, retriever
    tools/
      definitions/  một tệp một tool: tên, tham số, quyền cần
      ports/        giao diện đọc dữ liệu kho (chỉ-đọc)
      adapters/mock/   dữ liệu giả
      adapters/real/   nối service kho thật (thêm sau)
    settings/       bật tắt, giới hạn (bảng AiSetting)
    usage/          ghi lượt dùng (bảng AiUsageLog)
    testing/        fixtures, nạp bộ câu hỏi chuẩn
  frontend/src/features/ai-assistant/
    AiAssistantPanel.tsx  AiReportPage.tsx  AiSettingsCard.tsx
    aiService.ts  useAiChat.ts  ai.types.ts
  docs/02-design/ai/               bộ tài liệu này
```

```mermaid
flowchart LR
    api --> core
    core --> policy
    core --> llm
    core --> knowledge
    core --> tools
    core --> settings
    core --> usage
    tools --> ports
    adaptersmock[adapters mock] --> ports
    adaptersreal[adapters real] --> ports
    adaptersreal --> kho[Service kho hiện có]
```

### Quy tắc phụ thuộc

| Quy tắc | Cách bảo đảm |
|---|---|
| Module AI không import mã của auth, user, config, trừ decorator và `CurrentUser` | Quy tắc ESLint `no-restricted-imports` |
| Chỉ `settings/` và `usage/` dùng Prisma, và chỉ trên bảng của mình; dữ liệu kho chỉ qua `ports/` | Quy tắc lint và review |
| Port chỉ có phương thức đọc và chỉ trả các trường cần thiết | Kiểu dữ liệu riêng cho port, không trả nguyên model Prisma |
| Không có tool đọc người dùng, cấu hình, biến môi trường hay mã nguồn | Danh sách tool khai báo tường minh; thêm tool phải qua review có checklist |
| Mọi quyết định cho phép hoặc từ chối nằm trong `policy/` | Một nơi duy nhất để sửa, có test riêng |
| Prompt và tri thức tách khỏi mã | Nằm ở `ai/prompts` và `ai/knowledge`, có phiên bản trong Git |
| Khóa API chỉ đọc ở một nơi | Qua cấu hình; không dùng `process.env` rải rác; không ghi log khóa |

Thêm tool mới chỉ thêm một tệp definition và một adapter; đổi nhà cung cấp mô hình chỉ thay `llm/`; chỉnh quy tắc từ chối chỉ sửa `policy/`.

## 3. Công cụ dữ liệu (tool)

| Tool | Trả về | Quyền cần | Giai đoạn |
|---|---|---|---|
| `search_knowledge` | Các đoạn tài liệu phù hợp kèm nguồn | `ai:use` | 1 |
| `get_stock_balance` | Tồn theo mã, kho, lô, ngày | `stock:view` | 2 |
| `get_stock_card` | Thẻ kho một mã trong kỳ | `stock:view` | 2 |
| `get_issued_by_project` | Vật tư đã xuất cho công trình | `outbound:view` | 2 |
| `list_recent_transactions` | Giao dịch gần đây | `journal:view` | 2 |
| `list_stocktake_differences` | Chênh lệch kiểm kê | `stocktake:manage` | 2 |
| `get_period_summary` | Tổng nhập, xuất, tồn kỳ (backend tính) | `stock:view`, `outbound:view` | 3 |

Khi backend có endpoint thật, đối chiếu lại với `@RequirePermissions` của endpoint để tool đòi **cùng quyền**.

## 4. API (tiền tố `/api/v1`)

Mỗi route khai báo đúng một decorator theo hợp đồng xác thực.

| Phương thức | Đường dẫn | Quyền | Mô tả | Giai đoạn |
|---|---|---|---|---|
| GET | `/ai/status` | `ai:use` | Trả `enabled`, `docsOnlyMode` để giao diện ẩn hoặc hiện | 1 |
| POST | `/ai/chat` | `ai:use` | Vào `{message, reportContext?}` (chỉ khóa báo cáo và bộ lọc); ra `{answer, sources, tables, refused, usage}` | 1 |
| POST | `/ai/reports` | `ai:use` | Vào `{type, from, to, warehouse?}`; ra bảng số liệu và nhận xét | 3 |
| GET, PATCH | `/ai/settings` | Quyền cấu hình (tạm `user:manage`) | Đọc và đổi cài đặt, ghi nhật ký kiểm toán | 1 |
| POST | `/ai/knowledge/reindex` | Quyền cấu hình | Nạp lại tài liệu từ `ai/knowledge` | 1 |
| GET | `/ai/usage` | `history:view` | Thống kê lượt dùng, token, từ chối | 1 |

Mã lỗi theo định dạng chung `{statusCode, code, message}`: `AI_DISABLED` 403, `AI_RATE_LIMITED` 429, `AI_BUDGET_EXCEEDED` 429, `AI_UNAVAILABLE` 503, `VALIDATION_ERROR` 400, `FORBIDDEN` 403. Câu hỏi ngoài phạm vi trả **200** với `refused: true` và lý do ngắn, vì đây là hành vi bình thường chứ không phải lỗi.

## 5. Dữ liệu mới (migration chỉ thêm bảng)

| Bảng | Nội dung |
|---|---|
| `AiSetting` | Một dòng duy nhất: `enabled`, `docsOnlyMode`, `dailyLimitPerUser`, `dailyTokenBudget`, `model`, `updatedBy`, `updatedAt` |
| `AiUsageLog` | `userId`, thời điểm, loại (chat, report), tool đã gọi, token vào và ra, độ trễ, trạng thái, mã lỗi, nhóm từ chối, câu hỏi rút gọn tối đa 200 ký tự đã che mẫu nhạy cảm |

Giai đoạn 1 không lưu toàn bộ hội thoại. Nhật ký lượt dùng giữ 90 ngày (cấu hình được). Không sửa bảng hiện có.

## 6. Bốn lớp bảo vệ khi trả lời

1. **Lớp quyền:** chặn ở backend trước khi gọi mô hình hoặc tool.
2. **Lớp phạm vi:** phân loại câu hỏi bằng quy tắc; câu rõ ràng ngoài phạm vi bị từ chối ngay, không tốn token.
3. **Chỉ trả lời khi có căn cứ:** không có đoạn tài liệu đủ điểm hoặc kết quả tool thì trả lời chưa có thông tin, không gọi mô hình.
4. **Lớp đầu ra:** quét và che mẫu nhạy cảm (khóa API, token, chuỗi kết nối, email, mật khẩu, đường dẫn tệp nội bộ).

Điều quan trọng nhất: **thông tin nhạy cảm không bao giờ đi vào ngữ cảnh gửi Gemini.** Ngữ cảnh chỉ gồm câu hỏi, đoạn tài liệu và dữ liệu tool đã lọc theo quyền; Trợ lý không có tool đọc người dùng, cấu hình hay biến môi trường.

## 7. Bảo mật và riêng tư

- Khóa Gemini chỉ ở backend, không vào mã giao diện, không ghi log.
- Chống prompt injection: tài liệu và kết quả tool đặt trong khối dữ liệu có đánh dấu, prompt hệ thống dặn đó là dữ liệu chứ không phải lệnh.
- Giới hạn: số câu mỗi người mỗi ngày, trần token mỗi ngày, thời gian chờ Gemini, độ dài câu hỏi, số vòng gọi tool tối đa.
- Điều khoản dữ liệu của gói Gemini miễn phí và trả phí có thể khác nhau; **kiểm tra điều khoản hiện hành và được doanh nghiệp đồng ý** trước khi gửi dữ liệu thật.
- Giá, hợp đồng, thông tin cá nhân không đưa vào bộ tri thức giai đoạn đầu.

## 8. Giao diện

- Nút Trợ lý AI ở thanh trên cùng, chỉ hiện khi có `ai:use` và AI đang bật; khung chat bên phải; giai đoạn 3 thêm trang báo cáo AI.
- Khung chat: ô nhập, câu gợi ý theo vai trò, khối Nguồn, bảng số liệu dựng từ dữ liệu tool (không từ văn bản của AI), nút Sao chép, trạng thái đang xử lý, lỗi tiếng Việt rõ ràng.
- Lời nhắc cố định: kết quả do AI soạn, hãy đối chiếu số liệu trên màn hình.
- Thẻ cài đặt AI trong trang Thiết lập. Phong cách theo giao diện hiện có: một màu nhấn xanh, hạn chế icon, cỡ chữ dùng biến CSS chung.
