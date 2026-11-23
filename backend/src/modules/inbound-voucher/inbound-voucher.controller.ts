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
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/require-permissions.decorator';
import {
  ConfirmInboundVoucherDto,
  CancelInboundVoucherDto,
  CreateInboundVoucherDto,
  InboundVoucherListResponseDto,
  InboundVoucherResponseDto,
  ListInboundVouchersDto,
  TransitionInboundVoucherDto,
  UpdateInboundVoucherDto,
} from './inbound-voucher.dto';
import { InboundVoucherService } from './inbound-voucher.service';

@ApiTags('inbound-vouchers')
@ApiBearerAuth()
@ApiBadRequestResponse({ description: 'INVALID_INPUT' })
@ApiForbiddenResponse({ description: 'PERMISSION_DENIED' })
@ApiNotFoundResponse({ description: 'INBOUND_NOT_FOUND' })
@ApiConflictResponse({
  description: 'DOCUMENT_EXISTS / TRANSACTION_CONFLICT / REFERENCE_CHANGED',
})
@Controller('inbound-vouchers')
export class InboundVoucherController {
  constructor(private readonly service: InboundVoucherService) {}

  // BA UC04/UC05 + authorization-matrix: bảng kê phiếu nhập thuộc nhật ký,
  // tài khoản có journal:view được xem; ghi/Sửa/xác nhận thuộc inbound:manage.
  @Get()
  @RequirePermissions('journal:view')
  @ApiOkResponse({ type: InboundVoucherListResponseDto })
  @ApiOperation({ summary: 'Danh sách phiếu nhập' })
  list(@CurrentUser() actor: AuthUser, @Query() query: ListInboundVouchersDto) {
    return this.service.list(actor, query);
  }

  @Get(':id')
  @RequirePermissions('journal:view')
  @ApiOkResponse({ type: InboundVoucherResponseDto })
  @ApiOperation({ summary: 'Chi tiết phiếu nhập' })
  get(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.service.get(actor, id);
  }

  @Post()
  @RequirePermissions('inbound:manage')
  @ApiCreatedResponse({ type: InboundVoucherResponseDto })
  @ApiOperation({ summary: 'Tạo phiếu nhập nháp; chưa tăng tồn kho' })
  create(@CurrentUser() actor: AuthUser, @Body() dto: CreateInboundVoucherDto) {
    return this.service.create(actor, dto);
  }

  @Put(':id')
  @RequirePermissions('inbound:manage')
  @ApiOkResponse({ type: InboundVoucherResponseDto })
  @ApiOperation({ summary: 'Thay toàn bộ phiếu nhập nháp' })
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateInboundVoucherDto,
  ) {
    return this.service.update(actor, id, dto);
  }

  @Post(':id/transition')
  @RequirePermissions('inbound:manage')
  @HttpCode(200)
  @ApiOkResponse({ type: InboundVoucherResponseDto })
  @ApiOperation({
    summary:
      'Chuyển trạng thái vòng đời phiếu nhập (NCC nhận đơn / NCC giao hàng); không ghi tồn',
  })
  transition(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: TransitionInboundVoucherDto,
  ) {
    return this.service.transition(actor, id, dto);
  }

  @Post(':id/confirm')
  @RequirePermissions('inbound:manage')
  @HttpCode(200)
  @ApiOkResponse({ type: InboundVoucherResponseDto })
  @ApiOperation({
    summary: 'Xác nhận phiếu nhập; ghi tăng tồn và tự lên nhật ký nhập – xuất',
  })
  confirm(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: ConfirmInboundVoucherDto,
  ) {
    return this.service.confirm(actor, id, dto);
  }

  @Post(':id/cancel')
  @RequirePermissions('inbound:manage')
  @HttpCode(200)
  @ApiOkResponse({ type: InboundVoucherResponseDto })
  @ApiOperation({
    summary:
      'Hủy phiếu nhập ở mọi trạng thái; KTT hủy cả phiếu đã ghi sổ (tự đảo tồn)',
  })
  cancel(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: CancelInboundVoucherDto,
  ) {
    return this.service.cancel(actor, id, dto);
  }
}
