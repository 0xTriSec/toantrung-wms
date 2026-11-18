import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/require-permissions.decorator';
import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { ListAuditLogsDto } from './audit-log.dto';
import { AuditLogService } from './audit-log.service';

@ApiTags('audit-logs')
@ApiBearerAuth()
@RequirePermissions('history:view')
@Controller('audit-logs')
export class AuditLogController {
  constructor(private readonly service: AuditLogService) {}

  @Get()
  @ApiOperation({ summary: 'Nhat ky hoat dong that tu bang audit_logs (moi nhat len dau)' })
  @ApiOkResponse({ description: 'Danh sach audit logs that, khong mock' })
  list(@CurrentUser() actor: AuthUser, @Query() query: ListAuditLogsDto) {
    return this.service.list(actor, query);
  }
}
