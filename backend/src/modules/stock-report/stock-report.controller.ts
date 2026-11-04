import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/require-permissions.decorator';
import { InventoryQueryDto } from '../inventory-journal/inventory-query.dto';
import { InventoryQueryService } from '../inventory-journal/inventory-query.service';

@ApiTags('stock-reports')
@ApiBearerAuth()
@RequirePermissions('stock:view')
@Controller('stock-reports')
export class StockReportController {
  constructor(private readonly service: InventoryQueryService) {}

  @Get()
  @ApiOperation({
    summary: 'Nhập xuất tồn theo loại tồn, kho, mã vật tư và lô',
  })
  list(@Query() query: InventoryQueryDto) {
    return this.service.report(query);
  }
}
