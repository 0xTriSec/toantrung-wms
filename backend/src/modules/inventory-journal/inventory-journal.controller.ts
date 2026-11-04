import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/require-permissions.decorator';
import { JournalQueryDto } from './inventory-query.dto';
import { InventoryQueryService } from './inventory-query.service';

@ApiTags('inventory-journals')
@ApiBearerAuth()
@RequirePermissions('journal:view')
@Controller('inventory-journals')
export class InventoryJournalController {
  constructor(private readonly service: InventoryQueryService) {}

  @Get()
  @ApiOperation({ summary: 'Nhật ký biến động đã ghi sổ, lọc và phân trang' })
  list(@Query() query: JournalQueryDto) {
    return this.service.journal(query);
  }
}
