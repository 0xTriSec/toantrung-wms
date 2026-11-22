# AI-03. Kiến trúc, API và dữ liệu

| Mục | Nội dung |
|---|---|
| Mã tài liệu | AI-03 |
| Phiên bản | 0.5 |
| Ngày | 19/11/2026 |
| Trạng thái | GĐ1–GĐ4 + chế độ hỏi chung TẮT mặc định (ba tầng T3/T1/T2), máy tính nội bộ kế toán, `answerMode`, hạn mức T2 tách riêng |

## 1. Kiến trúc tổng thể

```mermaid
flowchart TB
    FE[Frontend: khung chat, trang bao cao AI, the cai dat]
    API[AiAssistantController: /api/v1/ai]
    G[Guard toan cuc: JWT, quyen theo route, gioi han toc do]
    SW[Cong tac AI: AI_ENABLED va ai_settings.enabled]
    ORCH[Orchestrator: scope-policy, tool-planner quy tac, ghep ngu canh]
    RAG[Knowledge retriever: BM25 trong RAM, top 3]
    TOOLS[AiToolExecutor + permission-gate: toi da 3 tool/luot chat]
    PORT[AiInventoryPort: PrismaInventoryAdapter doc DB that]
    LLM[LlmClient: Gemini REST hoac Mock]
    LOG[AiUsageLog + AiSettingAudit]
    DB[(PostgreSQL)]
    FE --> API --> G --> SW --> ORCH
    ORCH --> RAG
    ORCH --> TOOLS --> PORT --> DB
    ORCH --> LLM
    ORCH --> LOG --> DB
```

Lựa chọn chính (khớp code hiện tại):

- **Không tách dịch vụ AI riêng.** Module `AiAssistantModule` nằm trong backend NestJS, dùng chung guard JWT/quyền, prefix toàn cục `api/v1`.
- **Gọi Gemini qua REST từ backend** (`llm/gemini-client.ts`, `fetch` Node 22, header `x-goog-api-key`, không đặt khóa trong URL, không log khóa). `AI_PROVIDER=mock` dùng `MockLlmClient` cho CI/test; `AI_PROVIDER=gemini` mới gọi thật. Timeout `AI_REQUEST_TIMEOUT_MS` (mặc định 30000), retry tối đa 3 lần với backoff 300/600ms cho 429/500/503, `temperature: 0.2`. Script kiểm tra khóa thật nằm ở `qa/ai/gemini-smoke.mjs`, không chạy trong CI.
- **Dữ liệu kho đi qua port chỉ-đọc** (`tools/data-ports.ts`). `AiToolExecutor` mặc định dùng `PrismaInventoryAdapter` đọc trực tiếp `inventory`, `inventory_transactions`, `stock_take_details` (+ `material`, `warehouse`, `projectSite`); khởi tạo lỗi mới rơi về `MockInventoryAdapter`. Không còn chuyện “backend kho chưa xong” — GĐ2 đã đọc kho thật (commit `b74ea10`).
- **Tìm kiếm tri thức:** BM25 đơn giản trong bộ nhớ (`knowledge/retriever.ts`), chia đoạn theo tiêu đề `#{1,4}`, chuẩn hóa dấu tiếng Việt (`normalizeVietnamese`), chỉ nạp tệp có `access` là `noi-bo`/`cong-khai`/`internal`/`public`. `AiKnowledgeService` nạp lúc khởi động, `POST /ai/knowledge/reindex` nạp lại. Docker mount `./ai:/app/ai:ro` để đọc được trong container.
- **Lập kế hoạch tool bằng quy tắc, không để mô hình tự quyết** (`tools/tool-planner.ts`): ưu tiên thẻ kho > tồn kho > xuất theo công trình > nhật ký > chênh lệch > báo cáo kỳ; chuẩn hóa mã thành chữ hoa trước khi tra.

## 2. Cấu trúc thư mục

```text
toantrung-wms/
  ai/                              tri thức, prompt, bộ kiểm thử (không phải mã chạy)
    knowledge/  prompts/system.vi.md  eval/golden-set.json
  backend/src/modules/ai-assistant/
    ai-assistant.module.ts
    ai-config-permission.ts   hằng số AI_CONFIG_PERMISSION=user:manage, AI_USE_PERMISSION=ai:use, AI_USAGE_VIEW_PERMISSION=history:view
    api/            controller, dto (mỏng, không chứa logic)
    core/           orchestrator: scope-policy, input-guard, tool-planner, ghép ngữ cảnh, giới hạn bước
    policy/         scope-policy, input-guard, output-guard,
                    permission-gate, refusal-messages
    llm/            llm-client (interface), gemini-client, mock-llm-client
    knowledge/      knowledge.service, retriever (BM25), system-prompt (đọc ai/prompts/system.vi.md)
    tools/
      tool-planner.ts      lập kế hoạch tool bằng quy tắc tiếng Việt
      registry.ts          định nghĩa 7 tool + quyền cần
      data-executor.ts     AiToolExecutor: kiểm tra quyền, gọi port, dựng bảng
      data-ports.ts        interface AiInventoryPort (chỉ-đọc)
      adapters/prisma-inventory.adapter.ts   đọc DB thật (mặc định)
      adapters/mock-inventory.adapter.ts     dự phòng khi khởi tạo Prisma lỗi
    reports/        report-period.ts (chuẩn hóa kỳ giờ VN) + spec
    settings/       bật tắt, giới hạn (bảng ai_settings id=singleton)
    usage/          ghi lượt dùng (bảng ai_usage_logs)
  frontend/src/features/ai-assistant/
    AiAssistantPanel.tsx  AiReportPage.tsx  AiSettingsCard.tsx  AiSettingsPage.tsx
    aiService.ts  useAiChat.ts  ai.types.ts  ai-assistant.css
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

## 3. Công cụ dữ liệu (khớp `registry.ts` + `data-executor.ts` + `data-ports.ts`)

| Tool | Đọc từ DB thật | Quyền cần | Bảng dựng cho FE |
|---|---|---|---|
| `search_knowledge` | BM25 trên `ai/knowledge` (không qua DB) | `ai:use` | Không dựng bảng; trả `sources[]` (tệp + mục) |
| `get_stock_balance` | `material` + `inventory` (cộng `closingStock`, tối đa 100 dòng) | `stock:view` | Tồn kho `mã` (Mã, Tên, Kho, Tồn, Đơn vị) |
| `get_stock_card` | `inventory_transactions` (dựng tồn đầu/nhập/xuất/tồn cuối theo ngày VN) | `stock:view` | Thẻ kho (Ngày, Chứng từ, Loại, Số lượng, Tồn sau), trang 20 dòng |
| `get_issued_by_project` | `inventory_transactions` loại `OUT` theo `projectSite` | `outbound:view` | Xuất cho công trình (Ngày, Chứng từ, Mã VT, Tên, Số lượng, Kho) |
| `list_recent_transactions` | `inventory_transactions` mới nhất (tối đa 50) | `journal:view` | Nhật ký (Ngày, Chứng từ, Mã VT, Loại, Số lượng) |
| `list_stocktake_differences` | `stock_take_details` có `discrepancyQuantity != 0` | `stocktake:manage` | Chênh lệch (Phiếu, Kho, Mã VT, Hệ thống, Thực tế, Chênh) |
| `get_period_summary` | `inventory_transactions` gom theo (kho × mã), tồn đầu/nhập/xuất/tồn cuối | `stock:view` + `outbound:view` | Nhập xuất tồn (Kho, Mã VT, Tồn đầu, Nhập, Xuất, Tồn cuối), tối đa 100 nhóm |
| `get_low_stock_alerts` (GĐ4) | Tái dùng `getPeriodSummary` + `material_thresholds` + `materials.unit` + `warehouses.warehouseType`; công thức BA A–H | `stock:view` | Cảnh báo tồn thấp (Kho, Mã VT, Tồn, TB xuất/tháng, Nhóm, Ngưỡng, Thiếu, Tình trạng), tối đa 100 dòng |
| `list_reusable_recovered` (GĐ4) | `inventories.closingStock > 0` lọc kho thu hồi + `materialReturnDetails.materialCondition` | `stock:view` | Thu hồi tái sử dụng (Kho, Mã VT, Tên, SL, Tình trạng, Ghi chú), tối đa 50 dòng |
| `search_audit` (GĐ4) | `audit_logs` thật (thay mock `AuditLog.tsx`) | `history:view` | Nhật ký hoạt động (Thời gian, Hành động, Đối tượng, Mã), tối đa 20 dòng |

Thực tế khác bản thiết kế cũ: không còn `definitions/` + `ports/` + `adapters/mock|real` như sơ đồ cũ; code hiện tại gom thành `tool-planner.ts` (lập kế hoạch), `registry.ts` (khai báo tên + quyền), `data-ports.ts` (interface), `data-executor.ts` (thực thi + dựng bảng), `adapters/prisma-inventory.adapter.ts` (mặc định) và `mock-inventory.adapter.ts` (dự phòng). Quyền tool đã đối chiếu với quyền màn hình kho tương ứng.

## 4. API (tiền tố toàn cục `/api/v1`, khớp `ai-assistant.controller.ts`)

Mỗi route khai báo đúng một decorator theo hợp đồng xác thực.

| Phương thức | Đường dẫn đầy đủ | Quyền | Vào / ra thực tế |
|---|---|---|---|
| GET | `/api/v1/ai/status` | `ai:use` | Ra `{enabled, docsOnlyMode, generalQaEnabled}` để `Header.tsx` ẩn/hiện nút Trợ lý AI và giao diện biết chế độ hỏi chung (TẮT mặc định, đọc từ `AI_GENERAL_QA_ENABLED`) |
| POST | `/api/v1/ai/chat` | `ai:use` | Vào `{message (tối đa 20000 ký tự), reportContext?}` với `reportContext = {type?, from?, to?, warehouseCode?, materialCode?, projectCode?}` (chỉ khóa + bộ lọc, không gửi số liệu); ra `{answer, sources, tables, refused, refusalGroup, answerMode ('business' \| 'general'), usage}` |
| POST | `/api/v1/ai/reports` | `ai:use` | Vào `{type: daily\|weekly\|monthly\|custom, from?, to?, warehouseCode?, materialCode?}`; ra `{summary, tables, highlights, period:{type,from,to}, refused, refusalGroup, usage}` |
| POST | `/api/v1/ai/reports/low-stock` (GĐ4) | `ai:use` | Vào `{from?, to?, warehouseCode?, materialCode?}` (tool `get_low_stock_alerts`); ra `{summary, tables, highlights, period:{from,to}, monthsObserved, refused, refusalGroup}` |
| POST | `/api/v1/ai/reports/reusable` (GĐ4) | `ai:use` | Vào `{warehouseCode?, materialCode?}` (tool `list_reusable_recovered`); ra `{summary, tables, highlights, refused, refusalGroup}` |
| POST | `/api/v1/ai/audit/search` (GĐ4) | `ai:use` | Vào `{action?, entity?, entityId?}` (tool `search_audit`, kiểm tra `history:view` ở tầng tool); ra `{tables, items, refused, refusalGroup}` |
| GET | `/api/v1/ai/settings` | `user:manage` | Ra dòng `ai_settings` thô (`getRaw`, tự tạo dòng `singleton` nếu chưa có) |
| PATCH | `/api/v1/ai/settings` | `user:manage` | Vào `{enabled?, docsOnlyMode?, dailyLimitPerUser (1–10000)?, dailyTokenBudget (1000–100000000)?, model (tối đa 200 ký tự)?}`; ghi `ai_setting_audits` |
| POST | `/api/v1/ai/knowledge/reindex` | `user:manage` | Nạp lại `ai/knowledge`, ra `{chunks, dir}` |
| GET | `/api/v1/ai/usage` | `history:view` | Thống kê 7 ngày `{total, tokens, refused, byRefusal, days}` |

Mã lỗi theo định dạng chung `{statusCode, code, message}`: `AI_DISABLED` 403, `AI_RATE_LIMITED` 429, `AI_BUDGET_EXCEEDED` 429, `AI_UNAVAILABLE` 502/503/504, `VALIDATION_ERROR` 400, `FORBIDDEN` 403, `WAREHOUSE_NOT_FOUND` / `PROJECT_NOT_FOUND` 404. Câu hỏi ngoài phạm vi / thiếu quyền tool / thiếu căn cứ trả **200** với `refused: true` (`refusalGroup`: `out_of_scope` | `forbidden` | `write_request` | `no_evidence` | `disabled`), vì đây là hành vi bình thường chứ không phải lỗi.

## 5. Dữ liệu mới (khớp `schema.prisma` hiện tại, chỉ thêm bảng)

| Bảng (`@@map`) | Nội dung thực tế |
|---|---|
| `ai_settings` (`AiSetting`, id `singleton`) | `enabled` (mặc định `false`), `docs_only_mode`, `daily_limit_per_user` (mặc định 50), `daily_token_budget` (mặc định 500000), `model` (mặc định `gemini-3.5-flash-lite`), `updated_by`, `updated_at` |
| `ai_usage_logs` (`AiUsageLog`) | `user_id`, `kind` (`chat` / `report`), `created_at`, `latency_ms`, `status` (`ok` / `refused` / `error` / `disabled`), `error_code`, `refusal_group`, `tools_used[]`, `input_tokens`, `output_tokens`, `question_preview` (`varchar(200)`, đã che mẫu nhạy cảm) |
| `ai_setting_audits` (`AiSettingAudit`) | `actor_id`, `created_at`, `before`/`after` (JSON toàn dòng cài đặt) |
| `material_thresholds` (GĐ4, `MaterialThreshold`) | `material_code` PK, `group_code` A–H, `safety_months`, `manual_threshold` (đè tay), `updated_by`, `updated_at`; migration `20261113000000_ai_threshold_audit` |
| `audit_logs` (GĐ4, `AuditLog`) | `id`, `actor_id`, `action` (`ai:use` / `inbound:create` / `STOCKTAKE_CREATE` / `STOCKTAKE_COUNT` / `STOCKTAKE_SUBMIT` / `STOCKTAKE_APPROVE` / `STOCKTAKE_CANCEL` / ...), `entity` (`inbound-voucher` / `outbound-voucher` / `stocktake`), `entity_id`, `detail` JSON, `created_at`; thay mock `AuditLog.tsx` |

Không lưu toàn bộ hội thoại. Code hiện tại chưa đặt TTL xóa 90 ngày — `AiUsageService.stats(7)` chỉ thống kê 7 ngày gần nhất. Không sửa bảng hiện có.

## 6. Bốn lớp bảo vệ khi trả lời (khớp `orchestrator.ts` + `policy/`)

1. **Lớp quyền:** `aiRoutePermissions` chặn ở cửa route; `canUseTool` chặn từng tool trước khi đọc DB. Thiếu quyền trả `refused: true, refusalGroup: 'forbidden'` kèm quyền còn thiếu. Hỏi chung T2 không gọi tool nào (`toolsUsed: []`).
2. **Lớp phạm vi 3 tầng (`general-qa-policy.ts`):** T3 nhạy cảm luôn từ chối (kể cả khi BẬT, kể cả câu lẫn); T1 nghiệp vụ luôn đi đường có căn cứ; T2 chỉ khi BẬT + không T3 + không T1. Câu chung bị từ chối ngay khi TẮT, không tốn token.
3. **Chỉ trả lời khi có căn cứ (T1):** chat không có đoạn BM25 điểm > 0 và không có khối tool (kể cả khối `NO_DATA`) thì trả `no_evidence`, không gọi mô hình. Khối `NO_DATA`/`NOT_FOUND` vẫn được đưa vào LLM để nói rõ “đã kiểm tra kho thật”.
3b. **Cách ly T2:** ngữ cảnh chỉ `{question + system-general.vi.md}`, `contextBlocks: []`; test `orchestrator.spec.ts` bắt `lastRequest` khẳng định không chứa tài liệu/tool/tên hệ thống/công nghệ.
4. **Lớp đầu ra:** `scrubOutput` che email, `Bearer`, khóa API, chuỗi kết nối DB, đường dẫn Windows/Unix nội bộ; T2 thêm leak-guard thay toàn bộ câu trả lời bằng từ chối chuẩn nếu nhắc tên/công nghệ/định danh nội bộ; `questionPreview` rút gọn còn 200 ký tự đã che trước khi ghi log. Y tế/pháp lý/tài chính thêm nhắc kiểm chứng chuyên gia.

Điều quan trọng nhất: **thông tin nhạy cảm không bao giờ đi vào ngữ cảnh gửi Gemini.** Ngữ cảnh chỉ gồm câu hỏi, đoạn tài liệu và dữ liệu tool đã lọc theo quyền; Trợ lý không có tool đọc người dùng, cấu hình hay biến môi trường. Giới hạn đầu vào: câu hỏi trống/quá `AI_MAX_QUESTION_CHARS` (mặc định 2000)/chứa ký tự điều khiển thì trả `VALIDATION_ERROR` 400.

## 7. Bảo mật và riêng tư (khớp code hiện tại)

- Khóa Gemini chỉ ở backend (`GEMINI_API_KEY`, validate lúc khởi động: `AI_ENABLED=true` + `AI_PROVIDER=gemini` thì bắt buộc có, cấm giá trị mẫu `replace-with`), không vào mã giao diện, không ghi log (chỉ log `status`, độ trễ, token).
- Chống prompt injection: tài liệu và kết quả tool đặt trong khối dữ liệu có đánh dấu (`[DỮ LIỆU - NGUỒN: ...]`, `[TOOL ...]`), prompt hệ thống (`ai/prompts/system.vi.md`, có fallback trong `system-prompt.ts`) dặn đó là dữ liệu chứ không phải lệnh.
- Giới hạn: số lượt mỗi người mỗi ngày (`dailyLimitPerUser`, đếm cả chat + report), trần token vào+ra mỗi ngày toàn hệ thống (`dailyTokenBudget`), thời gian chờ Gemini (`AI_REQUEST_TIMEOUT_MS` mặc định 30000, retry 3 lần cho 429/500/503), độ dài câu hỏi (`AI_MAX_QUESTION_CHARS` mặc định 2000, tối đa DTO 20000), tối đa 3 tool/lượt chat, trang báo cáo tối đa 100 nhóm / 20 dòng mỗi bảng.
- Điều khoản dữ liệu của gói Gemini miễn phí và trả phí có thể khác nhau; **kiểm tra điều khoản hiện hành và được doanh nghiệp đồng ý** trước khi gửi dữ liệu thật.
- Giá, hợp đồng, thông tin cá nhân không đưa vào bộ tri thức giai đoạn đầu. Nhật ký chỉ lưu câu hỏi rút gọn 200 ký tự đã che email/khóa/đường dẫn.

## 8. Giao diện (khớp code `frontend/src/features/ai-assistant/` + `frontend/src/features/stock-report/` hiện tại)

- Nút “Trợ lý AI” trong `Header.tsx`, chỉ hiện khi người dùng có `ai:use` **và** `GET /ai/status` trả `enabled=true`; bấm mở `AiAssistantPanel` trong `.ai-drawer` cố định bên phải. Tắt AI thì nút và khung chat đều ẩn.
- Khung chat (`AiAssistantPanel.tsx` + `ai-assistant.css`, phong cách `ai-panel-modern`): avatar AI gradient, chip gợi ý dạng pill (5 câu mẫu), bong bóng user gradient xanh / assistant thẻ trắng bo tròn, ô nhập pill + nút Gửi gradient, hiệu ứng đang trả lời, chữ 13.5–15px. Bảng số liệu dựng từ `tables[]` của tool (không lấy từ văn bản AI); **không hiển thị khối “Nguồn: …”** ở cuối câu trả lời theo yêu cầu UX (backend vẫn trả `sources[]` để debug/kiểm toán). Lỗi tiếng Việt có dấu theo mã (`AI_DISABLED`, hết lượt, thiếu quyền, không khả dụng).
- Lời nhắc cố định dưới khung chat và trang báo cáo: “Kết quả do AI soạn, hãy đối chiếu số liệu trên màn hình.”
- Trang Báo cáo truyền thống (`StockReportPage.tsx`, route `/reports` trong `Sidebar` → Báo cáo → “Báo cáo nhập – xuất – tồn”, quyền `stock:view`): đọc số THẬT từ `GET /stock-reports` qua `fetchStockReports`, gom theo (kho × mã × lô × loại tồn) cho cả kỳ, tách 3 nhóm vật tư / CCDC / thu hồi; FE lọc theo ngày / kho / vật tư / lô / nhóm tồn, không dùng số demo tĩnh.
- Trang Báo cáo Mela AI beta (`AiReportPage.tsx`, route `/ai-report` trong `Sidebar` → Báo cáo → “Báo cáo Mela AI beta nhập xuất tồn”, quyền `stock:view` ở tầng route): CODE TÍNH SỐ, AI chỉ tùy chọn. 4 tab — `1. Nhập xuất tồn` (`GET /ai-report/inventory-summary`), `2. Gợi ý nhập kho (ngưỡng BA)` (`GET /ai-report/restock-suggestions` + `GET /ai-report/threshold-config`, `PUT /ai-report/threshold-config` cần `catalog:manage`), `3. Gợi ý xuất kho (thu hồi)` (`GET /ai-report/reuse-suggestions`), `4. Nhật ký hoạt động tạo lệnh` (`GET /ai-report/activity-log` cần `history:view`). Nút “Diễn giải bằng AI” gọi `POST /ai/reports|/low-stock|/reusable` (cần `ai:use`, tối đa 20 dòng đã tổng hợp, lỗi thì giữ diễn giải code 0 token). Tab 2 fetch 1 lần 100 dòng rồi lọc KPI/từ khóa ở client nên bấm KPI không reload, không nháy. Ô lọc dùng class scoped `.ai-report-filter`: control cao 38px, input-inner trong suốt không viền, bo 10px — không dùng global `report-liquid-glass.css` để tránh vỡ ô lọc AntD. Xuất CSV từng tab, font bảng 13.5–14px, header card 15px cho kế toán dễ đọc.
- Thẻ cài đặt (`AiSettingsCard.tsx` trong `AiSettingsPage.tsx`, route `/ai-settings`, cần `user:manage`): công tắc gạt `role="switch"` bật/tắt toàn công ty, nút “Nạp lại tri thức” gọi `POST /ai/knowledge/reindex` kèm dòng giải thích ngay dưới nút gạt, hiển thị `Chế độ hỏi chung: Bật/Tắt (chỉ đọc, theo /ai/status)`. Không còn hiển thị `docsOnlyMode`, giới hạn/người/ngày, trần token/ngày, tên model, thống kê 7 ngày (đã gỡ theo yêu cầu giới hạn).
- Chống kẹt cache sau build Docker: `frontend/nginx.conf` đặt `Cache-Control: no-cache, no-store, must-revalidate` cho `location /` (SPA) và `public, immutable` + `expires 1y` cho `/assets/`.
