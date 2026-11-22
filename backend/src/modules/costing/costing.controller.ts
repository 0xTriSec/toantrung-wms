import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../common/require-permissions.decorator';
import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { CostingService } from './costing.service';
import {
  CostingOverviewPageDto,
  CostingPreviewDto,
  CostingOverviewQueryDto,
  CostingPreviewQueryDto,
} from './costing.dto';
import { validated } from '../../common/validation';

/**
 * UC10 read-only (additive).
 * - Chỉ đọc tồn + đơn giá gần nhất và preview chênh lệch.
 * - KHÔNG ghi sổ, KHÔNG bút toán — chờ BA chốt Q14/Q29 + Fast.
 */
@ApiTags('costing')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Chưa đăng nhập hoặc token không hợp lệ' })
@ApiForbiddenResponse({ description: 'Thiếu quyền costing:adjust' })
@RequirePermissions('costing:adjust')
@Controller('costing')
export class CostingController {
  constructor(private readonly service: CostingService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Tồn kho + đơn giá gần nhất để đối chiếu điều chỉnh giá (chỉ đọc)' })
  @ApiOkResponse({ type: CostingOverviewPageDto })
  overview(@CurrentUser() actor: AuthUser, @Query() query: CostingOverviewQueryDto) {
    return this.service.overview(actor, query);
  }

  @Get('preview')
  @ApiOperation({ summary: 'Xem trước chênh lệch giá đề xuất (preview only, không ghi sổ)' })
  @ApiOkResponse({ type: CostingPreviewDto })
  preview(@CurrentUser() actor: AuthUser, @Query() query: CostingPreviewQueryDto) {
    const q = validated(CostingPreviewQueryDto, query);
    return this.service.preview(actor, q);
  }
}
