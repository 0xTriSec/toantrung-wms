import { Controller, Get, Post, Patch, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { UserRoleService, CreateAccountDto, UpdateAccountDto, RejectDto } from './user-role.service';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionsGuard } from '../../common/permissions.guard';
import { RequirePermissions } from '../../common/require-permissions.decorator';
import { CurrentUser } from '../../common/current-user.decorator';

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions('user:manage')
@Controller('users')
export class UserRoleController {
  constructor(private service: UserRoleService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách tài khoản, lọc, phân trang' })
  list(@Query() q: any) {
    return this.service.listUsers(q);
  }

  @Post()
  @ApiOperation({ summary: 'Tạo tài khoản (mustChangePassword=true)' })
  create(@Body() dto: CreateAccountDto, @CurrentUser('id') by: string) {
    return this.service.createUser(dto, by);
  }

  @Get('password-reset-requests')
  @ApiOperation({ summary: 'Danh sách yêu cầu cấp lại mật khẩu' })
  listResets(@Query('status') status?: string) {
    return this.service.listResetRequests(status);
  }

  @Post('password-reset-requests/:id/approve')
  @ApiOperation({ summary: 'Duyệt yêu cầu, sinh mật khẩu tạm (hiển thị một lần)' })
  approve(@Param('id') id: string, @CurrentUser('id') by: string) {
    return this.service.approveReset(id, by);
  }

  @Post('password-reset-requests/:id/reject')
  @ApiOperation({ summary: 'Từ chối yêu cầu cấp lại mật khẩu' })
  reject(@Param('id') id: string, @CurrentUser('id') by: string, @Body() dto: RejectDto) {
    return this.service.rejectReset(id, by, dto?.reason);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết tài khoản' })
  detail(@Param('id') id: string) {
    return this.service.getUser(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Sửa họ tên, vai trò, partnerId' })
  update(@Param('id') id: string, @Body() dto: UpdateAccountDto) {
    return this.service.updateUser(id, dto);
  }

  @Post(':id/lock')
  @ApiOperation({ summary: 'Khóa tài khoản, thu hồi mọi phiên' })
  lock(@Param('id') id: string, @CurrentUser('id') selfId: string) {
    return this.service.lockUser(id, selfId);
  }

  @Post(':id/unlock')
  @ApiOperation({ summary: 'Mở khóa tài khoản' })
  unlock(@Param('id') id: string) {
    return this.service.unlockUser(id);
  }
}

@ApiTags('roles')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions('user:manage')
@Controller()
export class RoleReadController {
  constructor(private service: UserRoleService) {}

  @Get('roles')
  @ApiOperation({ summary: 'Danh sách vai trò kèm quyền' })
  roles() {
    return this.service.listRoles();
  }

  @Get('permissions')
  @ApiOperation({ summary: 'Danh sách quyền' })
  permissions() {
    return this.service.listPermissions();
  }
}
