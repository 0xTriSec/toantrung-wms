import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CatalogErrorDto, CatalogQueryDto } from '../../common/catalog.dto';
import { RequirePermissions } from '../../common/require-permissions.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/current-user.decorator';
import { SupplierService } from './supplier.service';
import {
  CreateSupplierDto,
  UpdateSupplierDto,
  SupplierResponseDto,
  SupplierPageDto,
} from './supplier.dto';

@ApiTags('suppliers')
@ApiBearerAuth()
@ApiBadRequestResponse({
  type: CatalogErrorDto,
  description: 'Dữ liệu hoặc UUID không hợp lệ',
})
@ApiUnauthorizedResponse({
  type: CatalogErrorDto,
  description: 'Chưa đăng nhập hoặc token không hợp lệ',
})
@ApiForbiddenResponse({
  type: CatalogErrorDto,
  description: 'Thiếu quyền hoặc phải đổi mật khẩu',
})
@ApiNotFoundResponse({ type: CatalogErrorDto, description: 'NOT_FOUND' })
@ApiConflictResponse({
  type: CatalogErrorDto,
  description: 'CODE_EXISTS / RECORD_IN_USE',
})
@RequirePermissions('catalog:view')
@Controller('suppliers')
export class SupplierController {
  constructor(private readonly service: SupplierService) {}

  @Get()
  @ApiOperation({
    summary: 'Danh sách nhà cung cấp: tìm kiếm, lọc, phân trang',
  })
  @ApiOkResponse({ type: SupplierPageDto })
  list(@Query() query: CatalogQueryDto, @CurrentUser() user: AuthUser) {
    return this.service.list(query, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết nhà cung cấp' })
  @ApiOkResponse({ type: SupplierResponseDto })
  findOne(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.service.findOne(id, user);
  }

  @Post()
  @RequirePermissions('catalog:manage')
  @ApiOperation({ summary: 'Tạo nhà cung cấp' })
  @ApiCreatedResponse({ type: SupplierResponseDto })
  create(@Body() dto: CreateSupplierDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('catalog:manage')
  @ApiOperation({
    summary: 'Cập nhật hoặc kích hoạt lại nhà cung cấp (không đổi mã)',
  })
  @ApiOkResponse({ type: SupplierResponseDto })
  update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateSupplierDto,
  ) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('catalog:manage')
  @ApiOperation({
    summary: 'Ngừng sử dụng nhà cung cấp (giữ dữ liệu, không xóa cứng)',
  })
  @ApiOkResponse({ type: SupplierResponseDto })
  deactivate(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.service.deactivate(id);
  }
}
