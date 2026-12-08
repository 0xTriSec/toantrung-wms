import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  HttpCode,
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
import { StocktakeQueryDto } from './stocktake-query.dto';
import {
  CreateStocktakeDto,
  RecordStocktakeCountsDto,
  StocktakePageDto,
  StocktakeResponseDto,
  CancelStocktakeDto,
} from './stocktake.dto';
import { StocktakeService } from './stocktake.service';

@ApiTags('stocktakes')
@ApiResponse({
  status: 503,
  description:
    'STOCKTAKE_ADAPTERS_UNAVAILABLE: thao tác ghi chưa được cấu hình',
})
@ApiBearerAuth()
@ApiResponse({ status: 400, description: 'INVALID_INPUT' })
@ApiResponse({ status: 401, description: 'AUTH_REQUIRED' })
@ApiResponse({ status: 403, description: 'PERMISSION_DENIED' })
@ApiResponse({ status: 404, description: 'STOCKTAKE_NOT_FOUND' })
@ApiResponse({
  status: 409,
  description:
    'DOCUMENT_EXISTS / ALREADY_COUNTED / STOCKTAKE_LOCKED / TRANSACTION_CONFLICT / INSUFFICIENT_STOCK',
})
@RequirePermissions('stocktake:manage')
@Controller('stocktakes')
export class StocktakeController {
  constructor(private readonly service: StocktakeService) {}
  @Post()
  @ApiOperation({
    summary: 'Tạo đợt kiểm kê, chụp tồn hiện tại; không điều chỉnh tồn',
  })
  @ApiCreatedResponse({ type: StocktakeResponseDto })
  create(@CurrentUser() actor: AuthUser, @Body() dto: CreateStocktakeDto) {
    return this.service.create(actor, dto);
  }
  @Get()
  @ApiOperation({ summary: 'Danh sách đợt kiểm kê' })
  @ApiOkResponse({ type: StocktakePageDto })
  list(@CurrentUser() actor: AuthUser, @Query() query: StocktakeQueryDto) {
    return this.service.list(actor, query);
  }
  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết và chênh lệch kiểm kê; null là chưa đếm' })
  @ApiOkResponse({ type: StocktakeResponseDto })
  get(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.service.get(actor, id);
  }
  @Patch(':id/counts')
  @ApiOperation({
    summary:
      'Ghi nhận lần kiểm đếm đầu tiên; chỉ được khi đợt còn ở trạng thái nhập (IN_PROGRESS)',
  })
  @ApiOkResponse({ type: StocktakeResponseDto })
  recordCounts(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: RecordStocktakeCountsDto,
  ) {
    return this.service.recordCounts(actor, id, dto);
  }
  @Post(':id/submit')
  @HttpCode(200)
  @RequirePermissions('stocktake:manage')
  @ApiOperation({
    summary:
      'Gửi kết quả kiểm kê để xem xét; khóa số thực kiểm, chưa điều chỉnh tồn',
  })
  submit(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.service.submit(actor, id);
  }
  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermissions('stocktake:approve')
  @ApiOperation({
    summary:
      'Duyệt chênh lệch và ghi bút toán điều chỉnh vào sổ kho (delta = thực kiểm - tồn lúc đếm)',
  })
  approve(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.service.approve(actor, id);
  }
  @Post(':id/cancel')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Xóa mềm đợt kiểm kê kèm lý do, lưu vết, không đổi tồn kho',
  })
  @ApiOkResponse({ type: StocktakeResponseDto })
  cancel(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: CancelStocktakeDto,
  ) {
    return this.service.cancel(actor, id, dto);
  }
}
