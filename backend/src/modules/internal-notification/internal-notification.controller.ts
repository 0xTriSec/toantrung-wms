import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedOnly } from '../../common/authenticated-only.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/current-user.decorator';
import { InternalNotificationService } from './internal-notification.service';

/**
 * Thông báo nội bộ (chuông realtime) — Giai đoạn 2 (P0.1).
 *
 * Endpoint này chỉ trả về thông báo dành cho tài khoản đang gọi
 * (lọc theo id/vai trò ở tầng service), không lộ thông báo của người khác.
 *
 * Dùng `@AuthenticatedOnly()` (không gắn quyền cứng) vì người nhận thông báo
 * là Kế toán tổng hợp + Kế toán kho (đều có `outbound:view`), nhưng quyền đọc
 * thông báo phải do service kiểm tra theo phạm vi nhận để không lộ thông báo
 * của người khác.
 */
@ApiTags('internal-notifications')
@ApiBearerAuth()
@AuthenticatedOnly()
@Controller('internal-notifications')
export class InternalNotificationController {
  constructor(private readonly service: InternalNotificationService) {}

  @Get()
  @ApiOperation({
    summary: 'Danh sách thông báo nội bộ dành cho tôi (chuông thông báo)',
  })
  list(
    @CurrentUser() actor: AuthUser,
    @Query() query: { status?: string; page?: number; pageSize?: number },
  ) {
    return this.service.list(actor, query ?? {});
  }

  @Patch('read-all')
  @HttpCode(200)
  @ApiOperation({ summary: 'Đánh dấu toàn bộ thông báo của tôi đã đọc' })
  markAllRead(@CurrentUser() actor: AuthUser) {
    return this.service.markAllRead(actor);
  }

  @Patch(':id/read')
  @HttpCode(200)
  @ApiOperation({ summary: 'Đánh dấu một thông báo đã đọc' })
  markOneRead(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
  ) {
    return this.service.markOneRead(actor, id);
  }
}
