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
import { validated } from '../../common/validation';
import { RecoveryService } from './recovery.service';
import {
  ListRecoveryReturnsDto,
  RecoveryReturnPageDto,
  RecoveryReturnResponseDto,
  RecoverySummaryDto,
} from './recovery.dto';

/**
 * UC07 read-only (additive).
 * - Chỉ đọc bảng material_returns sẵn có, không tạo/sửa/xóa, không ghi tồn.
 * - Không động tới API cũ (inbound/outbound/journal/stock).
 */
@ApiTags('recovery')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Chưa đăng nhập hoặc token không hợp lệ' })
@ApiForbiddenResponse({ description: 'Thiếu quyền recovery:manage' })
@ApiNotFoundResponse({ description: 'NOT_FOUND' })
@RequirePermissions('recovery:manage')
@Controller('recovery')
export class RecoveryController {
  constructor(private readonly service: RecoveryService) {}

  @Get('returns')
  @ApiOperation({ summary: 'Danh sách phiếu thu hồi công trình trả về (chỉ đọc)' })
  @ApiOkResponse({ type: RecoveryReturnPageDto })
  list(@CurrentUser() actor: AuthUser, @Query() query: ListRecoveryReturnsDto) {
    const q = validated(ListRecoveryReturnsDto, query);
    return this.service.list(actor, q);
  }

  @Get('returns/summary')
  @ApiOperation({ summary: 'Tổng quan phiếu thu hồi (tổng + theo trạng thái + 5 phiếu mới)' })
  @ApiOkResponse({ type: RecoverySummaryDto })
  summary(@CurrentUser() actor: AuthUser) {
    return this.service.summary(actor);
  }

  @Get('returns/:id')
  @ApiOperation({ summary: 'Chi tiết một phiếu thu hồi (chỉ đọc)' })
  @ApiOkResponse({ type: RecoveryReturnResponseDto })
  findOne(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.service.findOne(actor, id);
  }
}
