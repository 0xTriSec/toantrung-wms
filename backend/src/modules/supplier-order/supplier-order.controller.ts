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
import { SupplierOrderService } from './supplier-order.service';
import {
  ListSupplierOrdersDto,
  SupplierOrderPageDto,
  SupplierOrderResponseDto,
} from './supplier-order.dto';

@ApiTags('supplier-orders')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Chưa đăng nhập hoặc token không hợp lệ' })
@ApiForbiddenResponse({ description: 'Thiếu quyền supplier-order:view-own' })
@ApiNotFoundResponse({ description: 'NOT_FOUND' })
@RequirePermissions('supplier-order:view-own')
@Controller('supplier-orders')
export class SupplierOrderController {
  constructor(private readonly service: SupplierOrderService) {}

  @Get()
  @ApiOperation({ summary: 'Đơn nhập của chính nhà cung cấp (lọc bắt buộc theo partnerId)' })
  @ApiOkResponse({ type: SupplierOrderPageDto })
  list(@CurrentUser() user: AuthUser, @Query() query: ListSupplierOrdersDto) {
    return this.service.list(user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết đơn của chính nhà cung cấp' })
  @ApiOkResponse({ type: SupplierOrderResponseDto })
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.service.findOne(user, id);
  }
}
