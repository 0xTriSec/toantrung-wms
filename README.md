# Toan Trung WMS

Hệ thống quản lý kho (Warehouse Management System) cho Công ty Cổ phần Điện tử Viễn thông Toàn Trung.

Trọng tâm: quản lý nhập – xuất – tồn trên một đầu mối thống nhất, có nhật ký chung, thẻ kho, kiểm kê và đối chiếu tồn thực tế.

## 1. Thông tin dự án

| Hạng mục | Nội dung |
|---|---|
| Trạng thái | Đang khởi tạo |
| Đơn vị nghiệp vụ | Bộ phận Kế toán kho |
| Quản lý mã nguồn | GitHub, mô hình monorepo |
| Nhánh tích hợp | `develop` |
| Nhánh ổn định | `main` |

## 2. Phạm vi nghiệp vụ

Phạm vi bám theo tài liệu yêu cầu doanh nghiệp và sơ đồ BPMN AS-IS nhập kho.

**Chú thích trạng thái**

| Trạng thái | Ý nghĩa |
|---|---|
| Đã ghi nhận | Có trong yêu cầu của Kế toán kho hoặc đã được BA xác nhận |
| Theo AS-IS | Có trong BPMN hiện trạng, quy trình mới cần xác nhận lại |
| Chờ xác nhận | Doanh nghiệp chưa chốt |
| Đề xuất | Do nhóm đề xuất |

| Module | Chức năng | Trạng thái |
|---|---|---|
| `auth`, `user-role` | Đăng nhập, phân quyền theo 5 vai trò, quản lý người dùng (tạo, đổi vai trò, khóa, ngừng sử dụng), quên mật khẩu (Kế toán tổng hợp duyệt cấp lại) | Đã ghi nhận |
| `material-catalog` | Danh mục vật tư: mã SPCT, tên, chủng loại, đơn vị tính | Đã ghi nhận |
| `material-catalog` | Mã vật tư không trùng, hậu tố theo đợt nhập khi giá thay đổi (ví dụ `N_ACG7512_1`), mong muốn sinh tự động | Đã ghi nhận |
| `material-catalog` | Quy tắc sinh hậu tố cụ thể, nguồn mã SPCT theo hợp đồng | Chờ xác nhận |
| `supplier`, `project-site` | Danh mục nhà cung cấp, công trình và đối tượng nhận | Đã ghi nhận |
| `project-site` | Cách chuẩn hóa mã công trình | Chờ xác nhận |
| `delivery-request` | Yêu cầu giao hàng gửi nhà cung cấp | Theo AS-IS |
| `quality-inspection` | Kiểm tra chất lượng hàng hóa | Theo AS-IS |
| `goods-receipt` | Tiếp nhận hàng, ghi mã lô, kiểm đếm theo phiếu giao hàng | Theo AS-IS |
| `supplier-return` | Gửi lại hàng không đạt, nhận giao lại | Theo AS-IS |
| `inbound-voucher` | Phiếu nhập theo tiến trình (Vừa tạo đơn, Đang giao, Hoàn thành), trường dữ liệu theo `confirmed-business-rules.md` | Đã ghi nhận |
| `outbound-voucher` | Phiếu xuất: ngày, mã vật tư, số lượng, đối tượng nhận, mã công trình | Đã ghi nhận |
| `outbound-voucher` | Giám đốc duyệt lệnh xuất dựa trên hợp đồng, kho xác nhận xuất. Hai trường hợp: phiếu đã duyệt và phiếu do kế toán tự tạo | Đã ghi nhận |
| `outbound-voucher` | Duyệt trong hệ thống hay ngoài hệ thống, người duyệt phiếu tự tạo | Chờ xác nhận |
| `inventory-journal` | Nhật ký nhập – xuất chung, tự phân loại vào nhập kho và xuất kho, lọc theo thời gian, mã vật tư, lô, công trình | Đã ghi nhận |
| `stock-card` | Thẻ kho từng mặt hàng: lịch sử nhập – xuất và tồn theo thời điểm | Đã ghi nhận |
| `stock-report` | Báo cáo tồn vật tư theo mã vật tư và mã lô | Đã ghi nhận |
| `stock-report` | Báo cáo tồn công cụ dụng cụ, tồn kho thu hồi | Đã ghi nhận |
| `stocktake` | Ghi nhận kiểm kê thực tế, đối chiếu và hiển thị chênh lệch | Đã ghi nhận |
| `stocktake` | Kế toán kho hoặc Kế toán tổng hợp xác nhận chênh lệch, Kế toán kho gửi yêu cầu Kế toán tổng hợp duyệt | Đã ghi nhận |
| `audit-log` | Lưu vết người thực hiện, xử lý sửa hoặc hủy giao dịch | Đã ghi nhận |
| `ai-assistant` | Trợ lý AI hỏi đáp tài liệu + số liệu kho thật + báo cáo nhập–xuất–tồn (nhánh `feature/ai-assistant`; GĐ1–GĐ2 đã commit, GĐ3 đã code xong chưa commit) | Đang triển khai |

Doanh nghiệp đã có công cụ tính giá (Fast). Cách hệ thống phối hợp với Fast (nhập giá hay tự tính giá xuất) chờ xác nhận, nên phần giá chưa nằm trong phạm vi triển khai đầu tiên.

### Nguyên tắc nghiệp vụ nhóm đề xuất

Các nguyên tắc dưới đây do nhóm đề xuất để thiết kế hệ thống, chưa phải yêu cầu đã được doanh nghiệp xác nhận.

| Nguyên tắc | Trạng thái |
|---|---|
| Không cho xuất vượt số lượng tồn khả dụng | Đề xuất |
| Phiếu xuất có trạng thái xử lý | Đề xuất |
| Giao dịch đã ghi nhận phải có lịch sử thao tác | Đề xuất |
| Sửa, hủy giao dịch phải lưu vết người thực hiện | Đã ghi nhận |
| Tồn kho cập nhật theo thời gian thực | Đã ghi nhận |
| Số tồn kho phải đối chiếu được với các giao dịch nhập – xuất đã ghi nhận; điều chỉnh số tồn phải có căn cứ và lịch sử | Đề xuất |

### Phân biệt các module theo dõi

| Module | Mục đích | Ví dụ |
|---|---|---|
| `inventory-journal` | Ghi nhận các nghiệp vụ nhập – xuất kho | Kế toán lập phiếu nhập 100 sản phẩm |
| `stock-card` | Lịch sử biến động và tồn của từng vật tư | Thẻ kho phản ánh mức tồn sau phiếu nhập |
| `audit-log` | Ghi nhận ai thao tác gì, vào thời điểm nào | Kế toán sửa phiếu, hệ thống lưu người sửa và nội dung thay đổi |

Ba module có trách nhiệm khác nhau và không gộp thành một.

## 3. Công nghệ

| Thành phần | Công nghệ |
|---|---|
| Ngôn ngữ | TypeScript |
| Frontend | React, Vite, Ant Design |
| Backend | Node.js, NestJS |
| Cơ sở dữ liệu | PostgreSQL |
| ORM và migration | Prisma |
| Xác thực | JWT, phân quyền theo vai trò |
| Tài liệu API | OpenAPI (Swagger) |
| Kiểm thử | Jest, Vitest, Postman, Playwright |
| Môi trường chạy thử | Docker Compose |
| CI/CD | GitHub Actions |

Phiên bản chi tiết xem tại `docs/05-onboarding/setup-guide.md`.

## 4. Kiến trúc hệ thống

```
Người dùng (trình duyệt)
        |
   Frontend (giao diện web)
        |  REST API
   Backend (xử lý nghiệp vụ, phân quyền)
        |
   Cơ sở dữ liệu
```

Hệ thống có 5 vai trò, mỗi tài khoản một vai trò: Kế toán kho, Kế toán tổng hợp, Giám đốc, Bộ phận kinh doanh (chỉ xem đơn xuất), Nhà cung cấp (mỗi nhà cung cấp một tài khoản, chỉ xem đơn của mình). Tài khoản do Kế toán tổng hợp tạo. Chi tiết tại `docs/02-design/authorization-matrix.md`.

Chi tiết sơ đồ ERD và đặc tả API đặt tại `docs/02-design/`.

## 5. Cấu trúc thư mục

```
toantrung-wms/
├── ai/
│   ├── knowledge/   # tri thức Trợ lý AI (.md theo chủ đề)
│   ├── prompts/     # prompt hệ thống (system.vi.md)
│   └── eval/        # bộ câu hỏi chuẩn (golden-set.json)
├── .github/
│   ├── workflows/
│   ├── ISSUE_TEMPLATE/
│   ├── CODEOWNERS
│   └── pull_request_template.md
│
├── docs/
│   ├── 01-business/
│   ├── 02-design/
│   │   ├── ai/          # tài liệu Trợ lý AI (AI-00 đến AI-05, bản 0.2 ngày 11/11/2026)
│   │   ├── erd/
│   │   ├── api-spec/
│   │   └── wireframes/
│   ├── 03-guidelines/
│   ├── 04-meetings/
│   └── 05-onboarding/
│
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/
│   │   └── seed.ts
│   └── src/
│       ├── modules/
│       ├── common/
│       └── config/
│
├── frontend/
│   └── src/
│       ├── features/
│       ├── components/
│       ├── services/
│       ├── routes/
│       └── assets/
│
├── qa/
│   ├── test-plan/
│   ├── test-cases/
│   ├── api-tests/
│   └── e2e-tests/
│
├── .editorconfig
├── .env.example
├── .gitignore
├── README.md
├── CONTRIBUTING.md
└── SECURITY.md
```

`CODEOWNERS` được thêm sau khi có đủ tài khoản GitHub của thành viên.

Khi khởi tạo Prisma, Backend Lead chốt một vị trí duy nhất cho `schema.prisma` và thư mục migration, và cấu hình Prisma trỏ đúng về đó. Không giữ bản thứ hai ở nơi khác.

Backend và frontend tổ chức theo cùng danh sách module nghiệp vụ ở mục 2 để người phụ trách hai phía dễ phối hợp. Cách chia nhỏ bên trong mỗi module do từng mảng quyết định theo công nghệ đã chọn.

Quy tắc đặt file trong từng thư mục xem tại `CONTRIBUTING.md`.

## 6. Hướng dẫn cài đặt

Hướng dẫn chi tiết (phiên bản công cụ, lệnh chạy) sẽ bổ sung tại `docs/05-onboarding/setup-guide.md`. Yêu cầu tối thiểu hiện tại:

1. Cài Git và cấu hình tên, email trùng với tài khoản GitHub.
2. Clone repository và chuyển sang nhánh `develop`.
3. Sao chép `.env.example` thành `.env` và điền giá trị trên máy cá nhân.

## 7. Tài liệu

| Tài liệu | Liên kết |
|---|---|
| Yêu cầu nghiệp vụ doanh nghiệp | [enterprise-requirements.md](docs/01-business/enterprise-requirements.md) |
| Sơ đồ BPMN AS-IS nhập kho | [bpmn-as-is-inbound.png](docs/01-business/bpmn-as-is-inbound.png) |
| Câu hỏi cần xác nhận với doanh nghiệp | [open-questions.md](docs/01-business/open-questions.md) |
| Sơ đồ BPMN bản gốc trên Drive | [Mở trên Google Drive](https://drive.google.com/file/d/1pXtCYsvHknKTlwvvfdyUg79PO0ahzynN/view?usp=sharing) |
| Quy tắc nghiệp vụ đã xác nhận | [confirmed-business-rules.md](docs/01-business/confirmed-business-rules.md) |
| Tài liệu BA (Google Docs) | [Mở tài liệu](https://docs.google.com/document/d/1-RlvbpUIdjlYWH6zTyZa-HpIxOToZ5ksbL4vJoAse7s/edit?tab=t.242tq6ghi5en) |
| Thiết kế Trợ lý AI (AI-00 tổng quan) | [README.md](docs/02-design/ai/README.md) |
| Chính sách trả lời AI (AI-01) | [01-tong-quan-va-pham-vi.md](docs/02-design/ai/01-tong-quan-va-pham-vi.md) |
| Phân quyền và bật/tắt AI (AI-02) | [02-phan-quyen-va-bat-tat.md](docs/02-design/ai/02-phan-quyen-va-bat-tat.md) |
| Kiến trúc, API, dữ liệu AI (AI-03) | [03-kien-truc-va-du-lieu.md](docs/02-design/ai/03-kien-truc-va-du-lieu.md) |
| Tri thức nội bộ AI (AI-04) | [04-tri-thuc-noi-bo.md](docs/02-design/ai/04-tri-thuc-noi-bo.md) |
| Đánh giá, lộ trình, rủi ro AI (AI-05) | [05-danh-gia-lo-trinh-quyet-dinh.md](docs/02-design/ai/05-danh-gia-lo-trinh-quyet-dinh.md) |

## 8. Quản lý công việc

Công việc được theo dõi trên GitHub Projects. Mỗi task là một Issue, gắn nhãn theo mảng (`auth`, `frontend`, `backend`, `qa`) và gán cho người phụ trách.

## 9. Nhóm và đóng góp

| Mảng | Số người | Trách nhiệm |
|---|---|---|
| Authentication | 2 | Đăng nhập, JWT, phân quyền, quản lý người dùng, gồm cả API và giao diện của các chức năng này |
| Frontend | 4 | Giao diện các module nghiệp vụ; tích hợp đăng nhập do Authentication cung cấp |
| Backend | 6 | Cơ sở dữ liệu và API nghiệp vụ; áp dụng phân quyền do Authentication cung cấp |
| QA/QC | 3 | Kiểm thử xuyên suốt các module |

Trước khi đóng góp, đọc [CONTRIBUTING.md](CONTRIBUTING.md). Vấn đề bảo mật xem [SECURITY.md](SECURITY.md).