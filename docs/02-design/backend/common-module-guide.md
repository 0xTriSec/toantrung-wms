# Backend common modules

- `PrismaModule`: cung cấp `PrismaService`; module nghiệp vụ dùng Prisma trong service/repository của mình.
- `GlobalHttpExceptionFilter`: chuẩn hóa lỗi HTTP và ẩn lỗi nội bộ.
- Global `ValidationPipe`: whitelist DTO, từ chối field lạ và transform dữ liệu khai báo.
- Auth common: guards, decorators và `@CurrentUser()`; route phải khai báo quyền rõ ràng.
- Inventory Core: `InventoryPostingPort` là ranh giới duy nhất để thay đổi tồn; các module chứng từ truyền transaction context.

Không đặt truy vấn nghiệp vụ hoặc logic voucher vào thư mục common. Khi code chỉ phục vụ một module, giữ nó trong module đó.
