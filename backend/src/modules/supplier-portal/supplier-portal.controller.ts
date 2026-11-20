import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../common/require-permissions.decorator';
import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { SupplierPortalService } from './supplier-portal.service';
import {
  ListSupplierPortalOrdersDto,
  SupplierPortalPageDto,
  SupplierPortalOrderDto,
  SupplierPortalSummaryDto,
} from './supplier-portal.dto';

/**
 * GĐ3 cổng NCC (read-only, đúng phạm vi BA đã chốt).
 * - Tuyến riêng dưới /api/v1/supplier-portal (không đổi bề mặt /supplier-orders hiện có).
 * - Mỗi route @RequirePermissions('supplier-order:view-own').
 * - Phạm vi LUÔN từ @CurrentUser().partnerId, KHÔNG nhận supplierId từ client.
 */
@ApiTags('supplier-portal')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Chưa đăng nhập hoặc token không hợp lệ' })
@ApiForbiddenResponse({ description: 'Thiếu quyền supplier-order:view-own' })
@ApiNotFoundResponse({ description: 'NOT_FOUND' })
@RequirePermissions('supplier-order:view-own')
@Controller('supplier-portal')
export class SupplierPortalController {
  constructor(private readonly service: SupplierPortalService) {}

  @Get('orders')
  @ApiOperation({ summary: 'Danh sách đơn của chính NCC (chỉ CONFIRMED/CANCELLED)' })
  @ApiOkResponse({ type: SupplierPortalPageDto })
  list(@CurrentUser() user: AuthUser, @Query() query: ListSupplierPortalOrdersDto) {
    return this.service.list(user, query);
  }

  @Get('summary')
  @ApiOperation({ summary: 'Tổng quan đơn của chính NCC' })
  @ApiOkResponse({ type: SupplierPortalSummaryDto })
  summary(@CurrentUser() user: AuthUser) {
    return this.service.summary(user);
  }

  @Get('orders/:id')
  @ApiOperation({ summary: 'Chi tiết đơn của chính NCC (404 nếu của NCC khác)' })
  @ApiOkResponse({ type: SupplierPortalOrderDto })
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.service.findOne(user, id);
  }
}
