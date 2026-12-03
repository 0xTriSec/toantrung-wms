import { Body, Controller, Get, Header, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/require-permissions.decorator';
import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { validated } from '../../common/validation';
import { AiReportService } from './ai-report.service';
import {
  AiReportActivityQuery,
  AiReportRestockQuery,
  AiReportReuseQuery,
  AiReportSummaryQuery,
  UpsertThresholdDto,
} from './ai-report.dto';

@ApiTags('ai-report')
@ApiBearerAuth()
@Controller('ai-report')
export class AiReportController {
  constructor(private readonly service: AiReportService) {}

  @Get('inventory-summary')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('stock:view', 'outbound:view')
  @ApiOperation({ summary: 'Nhập xuất tồn do code tính (0 token), phân trang server' })
  summary(@Query() query: AiReportSummaryQuery) {
    const q = validated(AiReportSummaryQuery, query);
    return this.service.inventorySummary({
      from: q.from,
      to: q.to,
      warehouseCode: q.warehouseCode,
      materialCode: q.materialCode,
      page: q.page,
      pageSize: q.pageSize,
      lotCode: q.lotCode,
      projectCode: q.projectCode,
      materialGroup: q.materialGroup,
      stockType: q.stockType,
      groupOriginal: q.groupOriginal,
    });
  }

  @Get('restock-suggestions')
  @RequirePermissions('stock:view')
  @ApiOperation({ summary: 'Gợi ý nhập kho theo ngưỡng BA, cửa sổ quan sát độc lập' })
  restock(@Query() query: AiReportRestockQuery) {
    const q = validated(AiReportRestockQuery, query);
    return this.service.restockSuggestions({
      warehouseCode: q.warehouseCode,
      materialCode: q.materialCode,
      status: q.status,
      page: q.page,
      pageSize: q.pageSize,
      q: q.q,
    });
  }

  @Get('reuse-suggestions')
  @RequirePermissions('stock:view')
  @ApiOperation({ summary: 'Gợi ý xuất kho thu hồi tồn > 0, badge QC' })
  reuse(@Query() query: AiReportReuseQuery) {
    const q = validated(AiReportReuseQuery, query);
    return this.service.reuseSuggestions({
      warehouseCode: q.warehouseCode,
      materialCode: q.materialCode,
      q: q.q,
      page: q.page,
      pageSize: q.pageSize,
    });
  }

  @Get('activity-log')
  @RequirePermissions('history:view')
  @ApiOperation({ summary: 'Nhật ký tạo lệnh thật từ audit_logs' })
  activity(@Query() query: AiReportActivityQuery) {
    const q = validated(AiReportActivityQuery, query);
    return this.service.activityLog({
      action: q.action,
      entity: q.entity,
      actorId: q.actorId,
      q: q.q,
      from: q.from,
      to: q.to,
      page: q.page,
      pageSize: q.pageSize,
    });
  }

  @Get('threshold-config')
  @RequirePermissions('stock:view')
  @ApiOperation({ summary: 'Tham số ngưỡng BA + override tay' })
  config() {
    return this.service.thresholdConfig();
  }

  @Put('threshold-config')
  @RequirePermissions('catalog:manage')
  @ApiOperation({ summary: 'Nhập/sửa ngưỡng tay từng mã (lưu người sửa + thời gian)' })
  upsert(@Body() dto: UpsertThresholdDto, @CurrentUser() actor: AuthUser) {
    const v = validated(UpsertThresholdDto, dto);
    return this.service.upsertThresholdOverride(v.materialCode, v.manualThreshold ?? null, actor.id);
  }
}
