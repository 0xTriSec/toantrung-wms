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
import { CatalogErrorDto } from '../../common/catalog.dto';
import { RequirePermissions } from '../../common/require-permissions.decorator';
import { MaterialCatalogService } from './material-catalog.service';
import {
  CreateMaterialDto,
  UpdateMaterialDto,
  MaterialResponseDto,
  MaterialPageDto,
  MaterialQueryDto,
} from './material-catalog.dto';

@ApiTags('materials')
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
@Controller('materials')
export class MaterialCatalogController {
  constructor(private readonly service: MaterialCatalogService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách vật tư: tìm kiếm, lọc, phân trang' })
  @ApiOkResponse({ type: MaterialPageDto })
  list(@Query() query: MaterialQueryDto) {
    return this.service.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết vật tư' })
  @ApiOkResponse({ type: MaterialResponseDto })
  findOne(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.service.findOne(id);
  }

  @Post()
  @RequirePermissions('catalog:manage')
  @ApiOperation({ summary: 'Tạo vật tư' })
  @ApiCreatedResponse({ type: MaterialResponseDto })
  create(@Body() dto: CreateMaterialDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('catalog:manage')
  @ApiOperation({ summary: 'Cập nhật hoặc kích hoạt lại vật tư' })
  @ApiOkResponse({ type: MaterialResponseDto })
  update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateMaterialDto,
  ) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('catalog:manage')
  @ApiOperation({
    summary: 'Ngừng sử dụng vật tư (giữ dữ liệu, không xóa cứng)',
  })
  @ApiOkResponse({ type: MaterialResponseDto })
  deactivate(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.service.deactivate(id);
  }
}
