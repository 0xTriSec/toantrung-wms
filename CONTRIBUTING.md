# Hướng dẫn đóng góp

Tài liệu này quy định cách làm việc chung để mã nguồn nhất quán và dễ kiểm soát.

## 1. Quy tắc nhánh

| Nhánh | Mục đích | Đẩy trực tiếp |
|---|---|---|
| `main` | Bản ổn định, dùng để demo hoặc bàn giao | Không, chỉ merge qua PR từ `develop` |
| `develop` | Nhánh tích hợp hằng ngày | Không, chỉ merge qua PR |
| `feature/<mảng>-<mô-tả>` | Chức năng mới | Người phụ trách |
| `fix/<mảng>-<mô-tả>` | Sửa lỗi | Người phụ trách |
| `docs/<mô-tả>` | Cập nhật tài liệu | Người phụ trách |

Ví dụ: `feature/be-material-catalog`, `feature/fe-goods-receipt`, `fix/fe-login-redirect`.

Nguyên tắc bắt buộc:

- Không push trực tiếp vào `main`.
- Không push trực tiếp vào `develop`.
- Luôn tạo nhánh làm việc từ `develop`.
- Mọi thay đổi vào `main` hoặc `develop` đều đi qua Pull Request.

## 2. Quy tắc commit

Theo Conventional Commits: `type(scope): mô tả ngắn ở thể mệnh lệnh`.

| type | Dùng khi |
|---|---|
| `feat` | Thêm chức năng |
| `fix` | Sửa lỗi |
| `docs` | Chỉ sửa tài liệu |
| `refactor` | Cải tổ code, không đổi hành vi |
| `test` | Thêm hoặc sửa test |
| `chore` | Cấu hình, thư viện, cấu trúc |
| `ci` | Cấu hình pipeline |

`scope` là tên module, ví dụ `auth`, `goods-receipt`, `stock-card`.

```
feat(material-catalog): add suffix code for price difference
fix(goods-receipt): correct quantity check against delivery note
docs: update BPMN inbound flow
```

Mỗi commit chỉ làm một việc. Không dùng thông điệp chung chung như `update`, `fix bug`.

## 3. Quy trình làm việc

1. Nhận task từ Issue trên GitHub Projects.
2. Tạo nhánh từ `develop`.
3. Commit nhỏ, thường xuyên.
4. Mở Pull Request vào `develop`, liên kết Issue bằng `Closes #<số>`.
5. Merge (squash) khi có ít nhất 1 người duyệt và CI đạt.
6. Xóa nhánh sau khi merge.

## 4. Quy tắc Pull Request

- Mỗi PR chỉ chứa một chức năng hoặc một lỗi.
- Không sửa code ngoài module mình phụ trách khi chưa trao đổi với người phụ trách module đó.
- Không tự duyệt PR của mình.
- Khi được yêu cầu sửa, đẩy thêm commit vào cùng nhánh, không mở PR mới.

## 5. Quy tắc đặt file

| Thư mục | Chứa | Không chứa |
|---|---|---|
| `docs/01-business/` | Yêu cầu doanh nghiệp, BPMN, mô tả quy trình | Code, dữ liệu thật |
| `docs/02-design/` | ERD, đặc tả API, wireframe | Ảnh chụp màn hình tạm |
| `docs/03-guidelines/` | Quy chuẩn phát triển | Ghi chú cá nhân |
| `docs/04-meetings/` | Biên bản họp `YYYY-MM-DD-chu-de.md` | Nội dung ngoài dự án |
| `docs/05-onboarding/` | Hướng dẫn cài môi trường | Mật khẩu, khóa truy cập |
| `backend/src/modules/` | Code từng nghiệp vụ | Code của module khác |
| `backend/src/common/` | Tiện ích dùng chung | Logic riêng của một module |
| `backend/src/config/` | Cấu hình đọc từ biến môi trường | Giá trị thật của bí mật |
| `frontend/src/features/` | Trang, component, state của từng nghiệp vụ | Component dùng chung |
| `frontend/src/components/` | Component dùng chung | Component gắn một nghiệp vụ |
| `frontend/src/services/` | Lớp gọi API | Logic giao diện |
| `database/schema/` | Sơ đồ và định nghĩa bảng | Dữ liệu thật |
| `database/migrations/` | Script thay đổi cấu trúc CSDL theo thứ tự | Thay đổi thủ công không có script |
| `database/seeds/` | Dữ liệu giả để chạy thử | Dữ liệu thật của công ty |
| `qa/` | Kế hoạch test, test case, test API, test E2E | Mã nguồn ứng dụng |
| `.github/` | CODEOWNERS, mẫu PR và Issue, workflows | Code ứng dụng |

Không tạo thư mục mới ở thư mục gốc khi chưa được Lead duyệt.

## 6. Quy ước đặt tên

| Đối tượng | Quy ước | Ví dụ |
|---|---|---|
| Thư mục và file tài liệu | `kebab-case` | `goods-receipt` |
| Biên bản họp | `YYYY-MM-DD-chu-de.md` | `2026-11-09-kickoff.md` |
| Endpoint API | Danh từ số nhiều, `kebab-case` | `/api/v1/goods-receipts` |

Quy ước đặt tên biến và hàm theo ngôn ngữ bổ sung vào `docs/03-guidelines/` sau khi chốt công nghệ.

## 7. Tiêu chí hoàn thành

Một task được coi là xong khi:

- Code đã được review và merge vào `develop`.
- Có test cho chức năng chính hoặc QA đã kiểm tra.
- CI đạt.
- Tài liệu API và README liên quan đã cập nhật.
- Không chứa bí mật hoặc dữ liệu thật.
- Trạng thái task trên GitHub Projects đã chuyển sang Done.

## 8. Bảo mật

Xem [SECURITY.md](SECURITY.md).
