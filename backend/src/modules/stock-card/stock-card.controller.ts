import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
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
    summary: 'Thẻ kho: tồn đầu kỳ, biến động và tổng cuối kỳ',
    description:
      'Period totals are exact decimal strings independent of display order. ' +
      'Until Core persists successful posting order, items[].balance is null, ' +
      'runningBalanceStatus is UNAVAILABLE_PENDING_POSTING_ORDER and orderStatus is DISPLAY_ONLY. ' +
      'Do not coerce unavailable balances to zero or derive them from sequence/document timestamps.',
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        opening: { type: 'string', example: '0.125' },
        inbound: { type: 'string', example: '11.001' },
        outbound: { type: 'string', example: '3.126' },
        closing: { type: 'string', example: '8' },
        runningBalanceStatus: {
          type: 'string',
          enum: ['UNAVAILABLE_PENDING_POSTING_ORDER'],
        },
        orderStatus: { type: 'string', enum: ['DISPLAY_ONLY'] },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              balance: { type: 'string', nullable: true, example: null },
            },
          },
        },
      },
    },
  })
  get(
    @Param('materialCode') materialCode: string,
    @Query() query: InventoryQueryDto,
  ) {
    return this.service.card(materialCode, query);
  }
}
