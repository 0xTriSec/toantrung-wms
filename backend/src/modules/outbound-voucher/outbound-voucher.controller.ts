import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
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
  CancelOutboundVoucherDto,
  CreateOutboundVoucherDto,
  CreateRecipientDto,
  OutboundVoucherPageDto,
  OutboundVoucherResponseDto,
  UpdateOutboundVoucherDto,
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
  @Post('recipients')
  @RequirePermissions('catalog:manage')
  @ApiOperation({ summary: 'Đăng ký đối tượng nhận' })
  createRecipient(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateRecipientDto,
  ) {
    return this.service.createRecipient(actor, dto);
  }
  @Get('recipients')
  @RequirePermissions('catalog:view')
  @ApiOperation({ summary: 'Danh mục đối tượng nhận' })
  listRecipients(
    @CurrentUser() actor: AuthUser,
    @Query() query: VoucherQueryDto,
  ) {
    return this.service.listRecipients(actor, query);
  }
  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermissions('outbound:approve')
  @ApiOperation({
    summary: 'Kế toán tổng hợp hoặc Giám đốc duyệt nội dung phiếu xuất trong hệ thống',
  })
  approve(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.service.approve(actor, id);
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
  @Put(':id')
  @RequirePermissions('outbound:create')
  @ApiOkResponse({ type: OutboundVoucherResponseDto })
  @ApiOperation({
    summary: 'Sửa phiếu xuất khi còn Nháp; chặn ghi đè nội dung đã được duyệt',
  })
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateOutboundVoucherDto,
  ) {
    return this.service.update(actor, id, dto);
  }
  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermissions('outbound:create')
  @ApiOkResponse({ type: OutboundVoucherResponseDto })
  @ApiOperation({
    summary: 'Hủy phiếu xuất chưa ghi sổ; phiếu đã xác nhận phải lập phiếu điều chỉnh',
  })
  cancel(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: CancelOutboundVoucherDto,
  ) {
    return this.service.cancel(actor, id, dto);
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
