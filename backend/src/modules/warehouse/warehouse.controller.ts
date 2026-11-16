import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthenticatedOnly } from '../../common/authenticated-only.decorator';
import {
  WarehouseListDto,
  WarehouseQueryDto,
} from './warehouse.dto';
import { WarehouseService } from './warehouse.service';

/**
 * Kho là danh mục hệ thống (seed/migration quản lý), chỉ có API đọc.
 *
 * Quyền: `@AuthenticatedOnly()` — không yêu cầu `catalog:view`.
 * Lý do: mọi vai trò tạo/duyệt phiếu đều cần chọn kho, nhưng `DIRECTOR`
 * (có `outbound:approve`) không có `catalog:view`. Danh sách kho chỉ là
 * tham chiếu đọc, không chứa dữ liệu tài chính hay dữ liệu đối tác.
 */
@ApiTags('warehouses')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Chưa đăng nhập hoặc token không hợp lệ' })
@AuthenticatedOnly()
@Controller('warehouses')
export class WarehouseController {
  constructor(private readonly service: WarehouseService) {}

  @Get()
  @ApiOperation({
    summary:
      'Danh sách kho (UUID + mã + tên + loại) — nguồn để FE chọn kho khi tạo phiếu',
  })
  @ApiOkResponse({ type: WarehouseListDto })
  list(@Query() query: WarehouseQueryDto) {
    return this.service.list(query);
  }

  @Get('all')
  @ApiOperation({
    summary: 'Toàn bộ kho (không phân trang) — dùng cho dropdown chọn kho',
  })
  @ApiOkResponse({ type: WarehouseListDto })
  all() {
    return this.service.all();
  }
}
