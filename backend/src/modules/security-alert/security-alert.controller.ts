import { Controller, Get, Patch, Param, Query, UseGuards, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionsGuard } from '../../common/permissions.guard';
import { RequirePermissions } from '../../common/require-permissions.decorator';
import { CurrentUser } from '../../common/current-user.decorator';
import { SecurityAlertService } from './security-alert.service';

/**
 * Cảnh báo an ninh đăng nhập thất bại theo IP.
 * - Chỉ Kế toán tổng hợp (GENERAL_ACCOUNTANT) được gọi: route phủ bởi
 *   @RequirePermissions('user:manage') — GENERAL_ACCOUNTANT có, DIRECTOR không có
 *   nên tự 403, không cần quyền mới, không tự đổi người nhận.
 */
@ApiTags('security-alerts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions('user:manage')
@Controller('security-alerts')
export class SecurityAlertController {
  constructor(private service: SecurityAlertService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách cảnh báo đăng nhập thất bại theo IP (chỉ Kế toán tổng hợp)' })
  list(@Query() q: any) {
    return this.service.listAlerts(q ?? {});
  }

  @Patch('read-all')
  @HttpCode(200)
  @ApiOperation({ summary: 'Đánh dấu đã đọc toàn bộ cảnh báo' })
  markAllRead(@CurrentUser('id') by: string) {
    return this.service.markAllRead(by);
  }

  @Patch(':id/read')
  @HttpCode(200)
  @ApiOperation({ summary: 'Đánh dấu đã đọc 1 cảnh báo' })
  markRead(@Param('id') id: string, @CurrentUser('id') by: string) {
    return this.service.markRead(id, by);
  }
}
