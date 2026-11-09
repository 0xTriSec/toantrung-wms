# Outbound Voucher API

## Tích hợp

AppModule của nhánh này dùng OutboundVoucherModule.registerAsync với OutboundCatalogAdapter và OutboundApprovalPolicy thật được Nest quản lý qua providers + inject. Không khởi tạo adapter bằng new trong AppModule. Các adapter dùng Prisma transaction của chứng từ. Không dùng unconfigured trên luồng runtime của AppModule. Fix advisory lock của Inventory Core được tách sang nhánh fix/be-inventory-advisory-lock để review độc lập; PR này không chứa fix Core. Cần merge fix Core trước để posting/confirm PostgreSQL hoạt động.

## API

Prefix `/api/v1`.

| Method | Path | Permission |
|---|---|---|
| POST | /outbound-vouchers | outbound:create |
| GET | /outbound-vouchers | outbound:view |
| GET | /outbound-vouchers/:id | outbound:view |
| POST | /outbound-vouchers/:id/approve | outbound:approve; role DIRECTOR |
| POST | /outbound-vouchers/:id/confirm | outbound:confirm |
| POST | /outbound-vouchers/recipients | catalog:manage |
| GET | /outbound-vouchers/recipients | catalog:view |

Tạo người nhận: `{ code, name }`; code là mã đối tượng do người có quyền catalog nhập, unique. Không seed người nhận giả cho production.

Tạo phiếu: `{ warehouseId, recipientId, issueDate: 'YYYY-MM-DD', projectId?, lines: [{ materialCode, batchId?, quantity }] }`. quantity là chuỗi Decimal(18,3) dương; IDs là UUID, materialCode là mã canonical. Trường danh tính/quyền/trạng thái/approval do client tự khai báo bị từ chối.

Workflow: DRAFT -> APPROVED -> CONFIRMED. Phiếu nháp chưa giữ/trừ tồn. Giám đốc khác người tạo mới được duyệt qua API; duyệt yêu cầu công trình active có contractNumber, người nhận active và đầy đủ nội dung. Nguồn hợp đồng hiện là ProjectSite.contractNumber, không phải tích hợp hệ thống hợp đồng bên ngoài.

Server lưu approver/time và digest của nội dung phiếu, người nhận, ngày chứng từ và tham chiếu hợp đồng. Xác nhận kiểm tra lại digest, approver còn ACTIVE/role DIRECTOR/quyền outbound:approve, danh mục và số lượng. Thay đổi nội dung hoặc tham chiếu sau duyệt bị chặn. Không cho client import approval/status; không có API sửa dòng sau duyệt.

Xác nhận khóa hàng phiếu, kiểm tra tham chiếu trong transaction, gọi Core.postOutbound cùng transaction rồi ghi CONFIRMED. Source/line keys ổn định; xác nhận lại không trừ hai lần. Core kiểm tra tồn nguyên tử, lỗi sau posting rollback cả movement và số dư. Movement dùng issueDate, không dùng thời điểm tạo phiếu. Module không tự cập nhật Inventory hoặc tự tạo movement thay Core.

Danh sách dùng `{ items,total,page,pageSize }`. Số lượng response là chuỗi 3 số lẻ; không trả giá hoặc digest. SALES vẫn fail closed cho tới khi có policy scope cụ thể; không mở quyền xem toàn bộ dựa trên giả định. Luồng xuất nội bộ/không hợp đồng và import phiếu đã duyệt bên ngoài chưa được mở; cần review nghiệp vụ riêng trước khi bổ sung.

## Schema và migration

Migration 20261108010000_outbound_approval_context thêm registry outbound_recipients và ba cột nullable recipient_id/issue_date/approval_digest, FK/index tương ứng. Giữ nguyên dòng legacy; phiếu thiếu context không thể tự động được xác nhận. Không backfill bằng người nhận/approval giả.

Chỉ áp dụng migration vào môi trường được cấp phép. Người triển khai cần backfill legacy bằng dữ liệu thật nếu muốn xử lý các phiếu cũ. Không sửa/xóa migration đã triển khai hoặc chạy reset.

## Kiểm thử

```sh
cd backend
npm run build
npx tsc --noEmit --incremental false
npx eslint 'src/modules/outbound-voucher/**/*.ts'
npm test -- --runInBand
npm run test:e2e -- --runInBand
```

E2E dùng AppModule/guard/JWT/Prisma/Core/adapter thật. Cần NODE_ENV=test, DATABASE_URL và OUTBOUND_TEST_DATABASE_URL (hoặc MASTER_DATA_TEST_DATABASE_URL chuyên dụng của CI) trỏ DB riêng có tên kết thúc _test, đã migration và seed tài khoản giả. Không fallback sang một URL production. Cấu hình JWT/seed qua môi trường riêng, không đưa secret vào repo.

backend/test/outbound-voucher.e2e-spec.ts kiểm tra tạo/đọc, receiver/catalog validation, Giám đốc duyệt, confirm, replay, hai request cùng phiếu, hai phiếu tranh tồn, rollback do trigger DB thử nghiệm, thiếu tồn, tamper approval content, người nhận inactive và permission JWT. Trigger chỉ được tạo/dọn trong DB test được phép.

Kết quả mới cho bản sửa DI: module unit/contract/DI 48/48, toàn unit backend 161/161; build/typecheck/lint PASS. Kết quả PostgreSQL cũ 8/8 feature và 110/110 toàn E2E được đo khi fix Core còn nằm trên nhánh; không dùng kết quả đó để tuyên bố bản đã tách Core PASS. E2E/CI cuối cần kiểm tra lại; thiếu fix Core trên develop là blocker posting. Không tự merge hoặc Projects Done.

Giữ nguyên backend/test/jest-e2e.json theo develop. E2E Xuất kho nằm trong backend/test để lệnh test:e2e và CI tự khám phá mà không đổi rootDir.
