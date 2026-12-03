import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/require-permissions.decorator';
import { StockReportQueryDto } from '../inventory-journal/inventory-query.dto';
import { InventoryQueryService } from '../inventory-journal/inventory-query.service';

@ApiTags('stock-reports')
@ApiBearerAuth()
@RequirePermissions('stock:view')
@Controller('stock-reports')
export class StockReportController {
  constructor(private readonly service: InventoryQueryService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Nhập xuất tồn theo loại tồn, kho, mã vật tư và lô',
    description:
      'materialGroup filters the exact catalog category before aggregation. ' +
      'Each item includes materialGroup and exact decimal string balances. ' +
      'negativeCount counts negative closing balances across all result groups before pagination. ' +
      'asOf identifies the fresh read-only database snapshot; no report cache is used. ' +
      'Material codes and lot IDs remain separate; groupOriginal=true uses approved policy.originalCodes and preserves each material/lot in details; unconfigured mapping returns 503.',
  })
  list(@Query() query: StockReportQueryDto) {
    return this.service.report(query);
  }
}
