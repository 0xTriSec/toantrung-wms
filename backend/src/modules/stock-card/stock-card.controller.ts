import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/require-permissions.decorator';
import { InventoryQueryDto } from '../inventory-journal/inventory-query.dto';
import { InventoryQueryService } from '../inventory-journal/inventory-query.service';

@ApiTags('stock-cards')
@ApiBearerAuth()
@RequirePermissions('stock:view')
@Controller('stock-cards')
export class StockCardController {
  constructor(private readonly service: InventoryQueryService) {}

  @Get(':materialCode')
  @ApiOperation({
    summary: 'Thẻ kho: tồn đầu kỳ, biến động và tồn sau mỗi dòng',
  })
  get(
    @Param('materialCode') materialCode: string,
    @Query() query: InventoryQueryDto,
  ) {
    return this.service.card(materialCode, query);
  }
}
