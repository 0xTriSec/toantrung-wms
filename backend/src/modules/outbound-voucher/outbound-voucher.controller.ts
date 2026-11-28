import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { CatalogErrorDto, CatalogQueryDto } from '../../common/catalog.dto';
import {
  CancelOutboundVoucherDto,
  CreateOutboundVoucherDto,
  CreateRecipientDto,
  OutboundVoucherPageDto,
  OutboundVoucherResponseDto,
  RecipientPageDto,
  RecipientResponseDto,
  RejectOutboundVoucherDto,
  UpdateOutboundVoucherDto,
  UpdateRecipientDto,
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
  @ApiCreatedResponse({ type: RecipientResponseDto })
  @ApiResponse({ type: CatalogErrorDto, status: 400, description: 'Dữ liệu không hợp lệ' })
  @ApiResponse({ type: CatalogErrorDto, status: 409, description: 'CODE_EXISTS' })
  createRecipient(
    @CurrentUser() actor: AuthUser,
    @Body() dto: CreateRecipientDto,
  ) {
    return this.service.createRecipient(actor, dto);
  }
  @Get('recipients')
  @RequirePermissions('catalog:view')
  @ApiOperation({ summary: 'Danh mục đối tượng nhận: tìm kiếm, lọc, phân trang' })
  @ApiOkResponse({ type: RecipientPageDto })
  listRecipients(
    @CurrentUser() actor: AuthUser,
    @Query() query: CatalogQueryDto,
  ) {
    return this.service.listRecipients(actor, query);
  }
  @Get('recipients/:id')
  @RequirePermissions('catalog:view')
  @ApiOperation({ summary: 'Chi tiết đối tượng nhận' })
  @ApiOkResponse({ type: RecipientResponseDto })
  getRecipient(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.service.findOneRecipient(actor, id);
  }
  @Patch('recipients/:id')
  @RequirePermissions('catalog:manage')
  @ApiOperation({ summary: 'Cập nhật hoặc kích hoạt lại đối tượng nhận (không đổi mã)' })
  @ApiOkResponse({ type: RecipientResponseDto })
  updateRecipient(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateRecipientDto,
  ) {
    return this.service.updateRecipient(actor, id, dto);
  }
  @Delete('recipients/:id')
  @RequirePermissions('catalog:manage')
  @ApiOperation({ summary: 'Ngừng sử dụng đối tượng nhận (giữ dữ liệu, không xóa cứng)' })
  @ApiOkResponse({ type: RecipientResponseDto })
  deactivateRecipient(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.service.deactivateRecipient(actor, id);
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

  @Post(':id/reject')
  @HttpCode(200)
  @RequirePermissions('outbound:reject')
  @ApiOkResponse({ type: OutboundVoucherResponseDto })
  @ApiOperation({
    summary:
      'Giám đốc từ chối phiếu xuất; bắt buộc có lý do, gửi thông báo realtime tới KTT + KHO',
  })
  @ApiResponse({
    status: 409,
    description:
      'OUTBOUND_NOT_DRAFT / OUTBOUND_CHANGED / INVALID_REJECT_REASON',
  })
  reject(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: RejectOutboundVoucherDto,
  ) {
    return this.service.reject(actor, id, dto);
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
