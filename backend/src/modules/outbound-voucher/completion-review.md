## Kết quả sau tách dependency (2026-11-08)

- Build backend, TypeScript và ESLint hai module: PASS.
- Test task: 6 suites, 71/71 PASS. Toàn backend: 21 suites, 184/184 PASS.
- Bản sao chỉ có Outbound trên nền develop: build PASS, 3 suites, 44/44 PASS.
- Bản sao chỉ có Stocktake trên nền develop: build PASS, 3 suites, 27/27 PASS.
- Không còn import chéo TypeScript giữa hai module. AppModule giữ nguyên byte so với đầu lượt refactor.
- Không xóa kịch bản test. HTTP/permission tests được chia theo owner; hai DI scenarios kết hợp được chia thành các scenarios riêng nên tổng số test tăng 2.
- Stocktake có validation.ts (giữ nguyên implementation), StocktakeQueryDto và StocktakeCatalogPort riêng để không phụ thuộc commit Outbound. Việc hợp nhất helper vào common trong tương lai cần owner cho phép, không thực hiện ở đây.
- Không stage, commit hoặc push. AppModule chỉ có hai import và hai đăng ký unconfigured từ lượt trước, giữ ngoài hai commit module dự kiến.
- Khi kiểm tra độc lập, Jest dùng runTestsByPath. Lượt đầu dùng testPathPattern bị khớp cả tên thư mục tạm, chọn thêm test HTTP của Inventory Query và gặp sandbox EPERM; đã sửa cách chọn test bằng đường dẫn chính xác, không sửa code/config để bỏ qua lỗi.

### Đề xuất commit, chưa thực hiện

1. feat(outbound-voucher): implement goods issue APIs — chỉ 11 file mới trong outbound-voucher.
2. feat(stocktake): implement stocktaking APIs — chỉ 11 file mới trong stocktake.

Hai commit không phụ thuộc nhau về source/test; mỗi PR có thể review riêng theo quy định một chức năng. AppModule là phần tích hợp riêng cần kế hoạch commit/PR được người dùng cho phép; hai commit module chưa đưa route vào ứng dụng chính. Adapter thật, PostgreSQL integration và nghiệp vụ chưa chốt vẫn là blocker ngoài phạm vi refactor.

> Refactor hiện tại: đã tách các kịch bản test theo từng module, loại import chéo, giữ nguyên validation và nghiệp vụ. Các con số test trong bảng dưới là kết quả lịch sử trước refactor; kết quả mới được báo cáo sau khi chạy lại.

> Cập nhật sau bàn giao: người dùng đã cho phép đăng ký AppModule. AppModule hiện dùng OutboundVoucherModule.unconfigured() và StocktakeModule.unconfigured(): đọc qua Prisma, ghi trả 503 vì thiếu adapter. Không dùng provider giả. Patch registerAsync bên dưới chỉ còn áp dụng cho bước kết nối adapter đầy đủ trong tương lai. Kết quả test mới xem báo cáo lượt đăng ký.

# Bàn giao tích hợp Outbound + Stocktake

Ngày kiểm tra: 2026-11-08. Nhánh: feature/be-outbound-stocktake.

## Kết quả chạy mới

Source hiện tại được sao chép sang môi trường tạm, không sao chép .env. Node 22.14.0 và dependency/Prisma Client đã chuẩn bị từ lần trước; không cài phần mềm hệ thống hoặc sửa package/lockfile repository trong lần này.

| Lệnh trong bản sao backend | Kết quả |
|---|---|
| npm run build | PASS |
| npx --no-install tsc --noEmit --incremental false | PASS |
| npx --no-install eslint 'src/modules/outbound-voucher/**/*.ts' 'src/modules/stocktake/**/*.ts' | PASS |
| npm test -- --runInBand --testPathPattern="outbound-voucher\|stocktake" | 4 suites, 68 tests PASS |
| npm test -- --runInBand | 19 suites, 181 tests PASS |

Lần chạy toàn bộ ban đầu: 17 HTTP tests thất bại do listen EPERM ở sandbox; chạy lại có quyền mở cổng localhost thì 181/181 PASS. Không chạy các e2e test trong backend/test và không kết nối PostgreSQL. Test DI mới compile hai module với Prisma mock, không chứng minh AppModule production khởi động thành công. Test từ chối scope Sales sai kiểu và chỉ chấp nhận boolean true từ approval adapter đã bổ sung.

## Dependency thực tế

- AuthUser/CurrentUser/RequirePermissions/PermissionsGuard được tái sử dụng; không xác thực JWT mới trong module.
- InventoryCoreService.postOutbound nhận transaction chung. getBalance dùng snapshot kiểm kê. Hai API này tồn tại và được export.
- MaterialCatalogService.findOne chỉ nhận database ID, không nhận transaction; không phải transaction-aware lookup theo materialCode mà port hiện tại yêu cầu.
- ProjectSiteService.findOne cũng không nhận transaction. Không có public service kiểm tra warehouse/batch độc lập cho contract này.
- Không có nguồn server-side xác minh Ma KH người nhận hoặc bằng chứng phê duyệt gắn với đúng nội dung phiếu. Không lấy status/actor từ client để bù.
- Vì vậy catalog/policy adapter hiện chỉ là contract, chưa có implementation production; không dựng adapter giả để chạy thật.

## Patch AppModule đề xuất — CHƯA ÁP DỤNG

Phải được người dùng xác nhận Leader cho phép. Mẫu dưới đây mô tả đúng phần import/đăng ký cần thêm, **chưa phải patch có thể áp dụng ngay**: ApprovedBusinessAdaptersModule, WarehouseCatalogAdapter và OutboundPolicyAdapter là tên đề xuất, chưa tồn tại. Owner cần cung cấp module export các adapter thật trước; sau đó thay tên/path bằng implementation đã review và xuất patch cuối cùng. Không thêm provider truy cập bảng của owner từ AppModule.

```diff
--- a/backend/src/app.module.ts
+++ b/backend/src/app.module.ts
@@
+import { OutboundVoucherModule } from './modules/outbound-voucher/outbound-voucher.module';
+import { StocktakeModule } from './modules/stocktake/stocktake.module';
+import {
+  ApprovedBusinessAdaptersModule,
+  WarehouseCatalogAdapter,
+  OutboundPolicyAdapter,
+} from './modules/approved-business-adapters';
@@
     InventoryCoreModule,
+    OutboundVoucherModule.registerAsync({
+      imports: [ApprovedBusinessAdaptersModule],
+      inject: [WarehouseCatalogAdapter, OutboundPolicyAdapter],
+      useFactory: (catalog, policy) => ({ catalog, policy }),
+    }),
+    StocktakeModule.registerAsync({
+      imports: [ApprovedBusinessAdaptersModule],
+      inject: [WarehouseCatalogAdapter],
+      useFactory: (catalog) => ({ catalog }),
+    }),
```

Chỉ import hai bare module là không đủ: chúng là DynamicModule, cần registerAsync và adapter hợp lệ. AppModule giữ nguyên. Không tuyên bố endpoint đã chạy từ ứng dụng chính.

## PostgreSQL integration bị chặn

Không có .env/.env.test local hoặc biến DATABASE_URL/TEST_DATABASE_URL được cấu hình trong môi trường kiểm tra; docker-compose chỉ mô tả DB chung, không chứng minh đây là DB test được phép ghi.

Cần DB Owner cung cấp/xác nhận:

1. PostgreSQL test riêng, dữ liệu tổng hợp, không dùng chung với công ty/nhóm; tên database/schema, quyền kết nối và quyền ghi fixture/cleanup được cho phép.
2. Cấu hình DATABASE_URL trỏ đúng DB đó qua kênh riêng; không gửi secret trong báo cáo. Nếu thiết kế runner dùng TEST_DATABASE_URL thì phải chọn và xác thực rõ biến này, không fallback sang DATABASE_URL production.
3. Migration hiện có đã được owner áp dụng; quyền chạy migration/schema setup phải được cấp riêng, không tự suy ra từ quyền chạy test.
4. Xác nhận thiết kế discrepancyQuantity (schema dbgenerated/chú thích generated nhưng migration tạo nullable Decimal thường), nguồn snapshot và trạng thái chứng từ.
5. Fixture giả cho Account/role/permission, kho, vật tư, lô, công trình và bằng chứng duyệt tin cậy; kế hoạch cleanup chỉ trong DB test.

Sau khi có AppModule được phép tích hợp + adapter thật + DB test được phép, cần chạy: tạo/đọc phiếu, duyệt/xác nhận, trừ tồn đúng, replay, thiếu tồn, hai phiếu cạnh tranh cùng balance, rollback sau Core và sau cập nhật chứng từ; tạo kiểm kê, snapshot nhiều dòng, đếm âm/dương/không lệch, đếm 0, persist và không thay đổi Inventory; HTTP qua JWT/guards thật.

Không có kết quả PostgreSQL integration ở thời điểm bàn giao này.

## Owner cần quyết định

- Backend Leader/Master Data: public contract nhận transaction cho catalog, adapter production và đăng ký AppModule.
- BA/Leader: bộ trạng thái PENDING hay DRAFT/APPROVED/CONFIRMED; hình thức duyệt, phạm vi Sales, người nhận, ngày chứng từ độc lập và chính sách không xuất âm Core đang bắt buộc.
- DB Owner: discrepancyQuantity, trường người nhận/ngày chứng từ, thời điểm snapshot và actor/time kiểm đếm từng dòng. stockTakerId hiện chỉ ghi người tạo đợt.
- Inventory Core owner: movement có sourceType/sourceId nhưng chưa ghi issueId; truy theo relation GoodsIssueNote.inventoryTransactions chưa đầy đủ.
- Team: đã tách test HTTP/DI và tạo validation/pagination/contract cục bộ cho Stocktake; hai module không import nhau. Có thể chia hai commit theo thư mục module. AppModule là thay đổi tích hợp riêng, giữ ngoài hai commit nếu chưa được phép stage.

## Terminal macOS

node và npm chưa có trong PATH của Terminal mặc định. Người dùng có thể vào https://nodejs.org/en/download, chọn bản LTS tương thích yêu cầu repo, macOS và đúng kiến trúc (máy kiểm tra là arm64), cài installer chính thức rồi mở Terminal mới và chạy node -v, npm -v. Việc cài hệ thống do người dùng quyết định; lần này không cài hoặc sửa shell profile. Bản Node tạm không thay thế cài đặt lâu dài và thư mục /private/tmp có thể bị dọn.

Để chụp kết quả trên Terminal ngay với bản source vừa kiểm tra:

```sh
cd /private/tmp/toantrung-be-check-t5u5i9hq/backend
export PATH="/private/tmp/node-v22.14.0-darwin-arm64/bin:$PATH"
npm run build
npx --no-install tsc --noEmit --incremental false
npm test -- --runInBand --testPathPattern="outbound-voucher|stocktake"
npm test -- --runInBand
```

Lệnh export chỉ tác động phiên Terminal hiện tại, không sửa cấu hình hệ thống. Bản sao tạm không tự cập nhật nếu repository thay đổi sau lần bàn giao.

## Git

Chưa stage/commit/push/PR. Chỉ đề xuất review các file trong hai thư mục task; không dùng git add . hoặc git add -A. Thống nhất với Leader một PR phối hợp hay hai PR có dependency theo CONTRIBUTING.md (mỗi PR một chức năng), rồi mới stage file cụ thể và dùng Conventional Commits khi người dùng cho phép.
