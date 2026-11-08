import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/require-permissions.decorator';
import {
  CreateOutboundVoucherDto,
  OutboundVoucherPageDto,
  OutboundVoucherResponseDto,
  VoucherQueryDto,
} from './outbound-voucher.dto';
import { OutboundVoucherService } from './outbound-voucher.service';

@ApiTags('outbound-vouchers')
@ApiResponse({
  status: 503,
  description: 'OUTBOUND_ADAPTERS_UNAVAILABLE: thao tác ghi chưa được cấu hình',
})
@ApiBearerAuth()
@ApiResponse({ status: 400, description: 'INVALID_INPUT' })
@ApiResponse({ status: 401, description: 'AUTH_REQUIRED' })
@ApiResponse({ status: 403, description: 'PERMISSION_DENIED' })
@ApiResponse({ status: 404, description: 'OUTBOUND_NOT_FOUND' })
@ApiResponse({
  status: 409,
  description:
    'OUTBOUND_NOT_APPROVED / APPROVAL_UNVERIFIED / INSUFFICIENT_STOCK / TRANSACTION_CONFLICT',
})
@Controller('outbound-vouchers')
export class OutboundVoucherController {
  constructor(private readonly service: OutboundVoucherService) {}

  @Post()
  @RequirePermissions('outbound:create')
  @ApiCreatedResponse({ type: OutboundVoucherResponseDto })
  @ApiOperation({ summary: 'Tạo phiếu nháp; chưa xuất hoặc giữ chỗ tồn kho' })
  create(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateOutboundVoucherDto,
  ) {
    return this.service.create(actor, dto);
  }
  @Get()
  @RequirePermissions('outbound:view')
  @ApiOkResponse({ type: OutboundVoucherPageDto })
  @ApiOperation({ summary: 'Danh sách phiếu xuất, không trả thông tin giá' })
  list(@CurrentUser() actor: AuthUser, @Query() query: VoucherQueryDto) {
    return this.service.list(actor, query);
  }
  @Get(':id')
  @RequirePermissions('outbound:view')
  @ApiOkResponse({ type: OutboundVoucherResponseDto })
  @ApiOperation({ summary: 'Chi tiết phiếu xuất' })
  get(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.service.get(actor, id);
  }
  @Post(':id/confirm')
  @HttpCode(200)
  @RequirePermissions('outbound:confirm')
  @ApiOkResponse({ type: OutboundVoucherResponseDto })
  @ApiOperation({
    summary:
      'Xác nhận phiếu đã duyệt; chặn nếu chưa có adapter xác minh tin cậy',
  })
  confirm(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.service.confirm(actor, id);
  }
}
