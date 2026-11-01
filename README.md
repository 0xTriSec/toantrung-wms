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
| Đã ghi nhận | Có trong yêu cầu do Kế toán kho cung cấp |
| Theo AS-IS | Có trong BPMN hiện trạng, quy trình mới cần xác nhận lại |
| Chờ xác nhận | Doanh nghiệp chưa chốt |
| Đề xuất | Do nhóm đề xuất |

| Module | Chức năng | Trạng thái |
|---|---|---|
| `auth`, `user-role` | Đăng nhập, phân quyền theo vai trò, quản lý người dùng | Đề xuất |
| `material-catalog` | Danh mục vật tư: mã SPCT, tên, chủng loại, đơn vị tính | Đã ghi nhận |
| `material-catalog` | Quy tắc mã mới, hậu tố theo đợt nhập (ví dụ `N_ACG7512_1`) | Chờ xác nhận |
| `supplier`, `project-site` | Danh mục nhà cung cấp, công trình và đối tượng nhận | Đã ghi nhận |
| `project-site` | Cách chuẩn hóa mã công trình | Chờ xác nhận |
| `delivery-request` | Yêu cầu giao hàng gửi nhà cung cấp | Theo AS-IS |
| `quality-inspection` | Kiểm tra chất lượng hàng hóa | Theo AS-IS |
| `goods-receipt` | Tiếp nhận hàng, ghi mã lô, kiểm đếm theo phiếu giao hàng | Theo AS-IS |
| `supplier-return` | Gửi lại hàng không đạt, nhận giao lại | Theo AS-IS |
| `inbound-voucher` | Phiếu nhập: ngày, mã vật tư, số lượng, giá, nhà cung cấp, mã lô, công trình | Đã ghi nhận |
| `outbound-voucher` | Phiếu xuất: ngày, mã vật tư, số lượng, đối tượng nhận, mã công trình | Đã ghi nhận |
| `outbound-voucher` | Liên kết lệnh sản xuất đã duyệt với phiếu xuất | Chờ xác nhận |
| `inventory-journal` | Nhật ký nhập – xuất chung, tự phân loại vào nhập kho và xuất kho, lọc theo thời gian, mã vật tư, lô, công trình | Đã ghi nhận |
| `stock-card` | Thẻ kho từng mặt hàng: lịch sử nhập – xuất và tồn theo thời điểm | Đã ghi nhận |
| `stock-report` | Báo cáo tồn vật tư theo mã vật tư và mã lô | Đã ghi nhận |
| `stock-report` | Báo cáo tồn công cụ dụng cụ, tồn kho thu hồi | Chờ xác nhận |
| `stocktake` | Ghi nhận kiểm kê thực tế, đối chiếu và hiển thị chênh lệch | Đã ghi nhận |
| `stocktake` | Quy trình xác nhận và xử lý chênh lệch | Chờ xác nhận |
| `audit-log` | Lưu vết người thực hiện, xử lý sửa hoặc hủy giao dịch | Chờ xác nhận |

Giá vật tư và phương pháp tính giá trị tồn kho thuộc nhóm chờ xác nhận và chưa nằm trong phạm vi triển khai.

### Nguyên tắc nghiệp vụ nhóm đề xuất

Các nguyên tắc dưới đây do nhóm đề xuất để thiết kế hệ thống, chưa phải yêu cầu đã được doanh nghiệp xác nhận.

| Nguyên tắc | Trạng thái |
|---|---|
| Không cho xuất vượt số lượng tồn khả dụng | Đề xuất |
| Phiếu xuất có trạng thái xử lý | Đề xuất |
| Giao dịch đã ghi nhận phải có lịch sử thao tác | Đề xuất |
| Điều chỉnh hoặc hủy giao dịch theo quy trình doanh nghiệp xác nhận | Chờ xác nhận |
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

Vai trò người dùng theo BPMN: Kế toán kho, Bộ phận kỹ thuật, Quản trị viên. Nhà cung cấp là bên ngoài, việc cho đăng nhập hệ thống hay không cần xác nhận.

Chi tiết sơ đồ ERD và đặc tả API đặt tại `docs/02-design/`.

## 5. Cấu trúc thư mục

```
toantrung-wms/
├── .github/
│   ├── workflows/
│   ├── ISSUE_TEMPLATE/
│   ├── CODEOWNERS
│   └── pull_request_template.md
│
├── docs/
│   ├── 01-business/
│   ├── 02-design/
│   │   ├── erd/
│   │   ├── api-spec/
│   │   └── wireframes/
│   ├── 03-guidelines/
│   ├── 04-meetings/
│   └── 05-onboarding/
│
├── backend/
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
├── database/
│   ├── schema/
│   ├── migrations/
│   └── seeds/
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
| Tài liệu BA (Google Docs) | [Mở tài liệu](https://docs.google.com/document/d/1-RlvbpUIdjlYWH6zTyZa-HpIxOToZ5ksbL4vJoAse7s/edit?tab=t.242tq6ghi5en) |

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
