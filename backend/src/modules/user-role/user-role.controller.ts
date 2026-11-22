import { Controller, Get, Post, Patch, Param, Body, Query, UseGuards, Header, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { UserRoleService, CreateAccountDto, UpdateAccountDto, RejectDto, StatusActionDto } from './user-role.service';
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

  @Get('login-history')
  @ApiOperation({ summary: 'Lịch sử đăng nhập (chỉ Kế toán tổng hợp, từ bảng auth_events)' })
  listLoginHistory(@Query() q: any) {
    return this.service.listLoginHistory(q ?? {});
  }

  @Post('password-reset-requests/:id/approve')
  @ApiOperation({ summary: 'Duyệt yêu cầu, sinh mật khẩu tạm (hiển thị một lần)' })
  // 2.3: Phản hồi chứa mật khẩu tạm đặt Cache-Control: no-store.
  @Header('Cache-Control', 'no-store')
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
  @ApiOperation({ summary: 'Sửa họ tên, vai trò, partnerId (đổi vai trò cần reason, vai trò nhạy cảm cần currentPassword)' })
  update(@Param('id') id: string, @Body() dto: UpdateAccountDto, @CurrentUser('id') actorId: string) {
    return this.service.updateUser(id, dto, actorId);
  }

  @Post(':id/lock')
  @HttpCode(200)
  @ApiOperation({ summary: 'Khóa tài khoản, thu hồi mọi phiên (chỉ ACTIVE -> LOCKED)' })
  lock(@Param('id') id: string, @CurrentUser('id') selfId: string) {
    return this.service.lockUser(id, selfId);
  }

  @Post(':id/unlock')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mở khóa tài khoản (chỉ LOCKED -> ACTIVE)' })
  unlock(@Param('id') id: string) {
    return this.service.unlockUser(id);
  }

  @Post(':id/disable')
  @HttpCode(200)
  @ApiOperation({ summary: 'Ngừng sử dụng tài khoản, thu hồi mọi phiên (ACTIVE/LOCKED -> DISABLED)' })
  disable(@Param('id') id: string, @CurrentUser('id') selfId: string, @Body() dto?: StatusActionDto) {
    return this.service.disableUser(id, selfId, dto);
  }

  @Post(':id/enable')
  @HttpCode(200)
  @ApiOperation({ summary: 'Kích hoạt lại tài khoản DISABLED' })
  enable(@Param('id') id: string) {
    return this.service.enableUser(id);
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
