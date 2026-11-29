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
import { ProjectSiteService } from './project-site.service';
import {
  CreateProjectSiteDto,
  UpdateProjectSiteDto,
  ProjectSiteResponseDto,
  ProjectSitePageDto,
  ProjectMaterialPageDto,
} from './project-site.dto';

@ApiTags('project-sites')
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
@Controller('project-sites')
export class ProjectSiteController {
  constructor(private readonly service: ProjectSiteService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách công trình: tìm kiếm, lọc, phân trang' })
  @ApiOkResponse({ type: ProjectSitePageDto })
  list(@Query() query: CatalogQueryDto) {
    return this.service.list(query);
  }

  @Get(':id/materials')
  @ApiOperation({
    summary: 'Vật tư đã nhập/xuất của công trình (chỉ đọc)',
  })
  @ApiOkResponse({ type: ProjectMaterialPageDto })
  materials(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.service.materials(id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết công trình' })
  @ApiOkResponse({ type: ProjectSiteResponseDto })
  findOne(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.service.findOne(id);
  }

  @Post()
  @RequirePermissions('catalog:manage')
  @ApiOperation({ summary: 'Tạo công trình' })
  @ApiCreatedResponse({ type: ProjectSiteResponseDto })
  create(@Body() dto: CreateProjectSiteDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('catalog:manage')
  @ApiOperation({ summary: 'Cập nhật hoặc kích hoạt lại công trình' })
  @ApiOkResponse({ type: ProjectSiteResponseDto })
  update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateProjectSiteDto,
  ) {
    return this.service.update(id, dto);
  }

  @Delete(':id')
  @RequirePermissions('catalog:manage')
  @ApiOperation({
    summary: 'Ngừng sử dụng công trình (giữ dữ liệu, không xóa cứng)',
  })
  @ApiOkResponse({ type: ProjectSiteResponseDto })
  deactivate(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.service.deactivate(id);
  }
}
