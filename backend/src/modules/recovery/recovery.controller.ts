import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { RequirePermissions } from '../../common/require-permissions.decorator';
import { CurrentUser, type AuthUser } from '../../common/current-user.decorator';
import { validated } from '../../common/validation';
import { RecoveryService } from './recovery.service';
import {
  CreateRecoveryReturnDto,
  CancelRecoveryReturnDto,
  ListRecoveryReturnsDto,
  RecoveryMaterialSuggestionDto,
  RecoveryProjectMaterialSuggestionDto,
  RecoveryReturnPageDto,
  RecoveryReturnResponseDto,
  RecoverySummaryDto,
  UpdateRecoveryReturnDto,
} from './recovery.dto';

/**
 * UC07 read-only (additive).
 * - Chỉ đọc bảng material_returns sẵn có, không tạo/sửa/xóa, không ghi tồn.
 * - Không động tới API cũ (inbound/outbound/journal/stock).
 */
@ApiTags('recovery')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Chưa đăng nhập hoặc token không hợp lệ' })
@ApiForbiddenResponse({ description: 'Thiếu quyền recovery:manage' })
@ApiNotFoundResponse({ description: 'NOT_FOUND' })
@RequirePermissions('recovery:manage')
@Controller('recovery')
export class RecoveryController {
  constructor(private readonly service: RecoveryService) {}

  @Get('returns')
  @ApiOperation({ summary: 'Danh sách phiếu thu hồi công trình trả về (chỉ đọc)' })
  @ApiOkResponse({ type: RecoveryReturnPageDto })
  list(@CurrentUser() actor: AuthUser, @Query() query: ListRecoveryReturnsDto) {
    const q = validated(ListRecoveryReturnsDto, query);
    return this.service.list(actor, q);
  }

  @Get('returns/summary')
  @ApiOperation({ summary: 'Tổng quan phiếu thu hồi (tổng + theo trạng thái + 5 phiếu mới)' })
  @ApiOkResponse({ type: RecoverySummaryDto })
  summary(@CurrentUser() actor: AuthUser) {
    return this.service.summary(actor);
  }

  /**
   * BA 2026-11-29: gợi ý vật tư có thể thu hồi (tồn kho thu hồi + vật tư
   * đã xuất cho công trình).
   *
   * ⚠ Route này PHẢI khai báo TRƯỚC `returns/:id`, nếu không NestJS sẽ khớp
   * `material-suggestions` vào `:id` và trả 400 (ParseUUIDPipe).
   */
  @Get('returns/material-suggestions')
  @ApiOperation({ summary: 'Gợi ý vật tư có thể thu hồi (chỉ đọc)' })
  @ApiOkResponse({ type: RecoveryMaterialSuggestionDto, isArray: true })
  suggestMaterials(
    @CurrentUser() actor: AuthUser,
    @Query('projectId') projectId?: string,
    @Query('q') q?: string,
  ) {
    return this.service.suggestMaterials(actor, { projectId, q });
  }

  /**
   * BA 2026-11-29: gợi ý vật tư thu hồi THEO MỘT CÔNG TRÌNH.
   *
   * Trả về đúng những vật tư công trình đó đã nhập/xuất, kèm số lượng còn
   * thu hồi được — để Kế toán kho chọn lại thay vì gõ tay.
   *
   * ⚠ Route này PHẢI khai báo TRƯỚC `returns/:id` (xem ghi chú bên dưới).
   */
  @Get('returns/project-materials')
  @ApiOperation({
    summary: 'Gợi ý vật tư thu hồi theo công trình (chỉ đọc)',
  })
  @ApiOkResponse({ type: RecoveryProjectMaterialSuggestionDto, isArray: true })
  suggestProjectMaterials(
    @CurrentUser() actor: AuthUser,
    @Query('projectId') projectId: string,
  ) {
    return this.service.suggestProjectMaterials(actor, projectId);
  }

  @Get('returns/:id')
  @ApiOperation({ summary: 'Chi tiết một phiếu thu hồi (chỉ đọc)' })
  @ApiOkResponse({ type: RecoveryReturnResponseDto })
  findOne(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ) {
    return this.service.findOne(actor, id);
  }

  /**
   * BA 2026-11-29: tạo phiếu thu hồi vật tư về kho thu hồi.
   *
   * KHÁC `POST /inbound-vouchers`: không cần nhà cung cấp, bắt buộc có
   * công trình (Mã SPCT) và kho phải là kho thu hồi (`warehouse_type=RETURNS`).
   */
  @Post('returns')
  @ApiOperation({
    summary: 'Tạo phiếu thu hồi vật tư về kho thu hồi (ghi tồn kho thu hồi)',
  })
  @ApiOkResponse({ type: RecoveryReturnResponseDto })
  create(
    @CurrentUser() actor: AuthUser,
    @Body() body: CreateRecoveryReturnDto,
  ) {
    return this.service.create(actor, body);
  }

  /**
   * BA 2026-11-29 lần 6: ĐIỀU CHỈNH phiếu thu hồi — sửa TẠI CHỖ phiếu gốc.
   *
   * Vì sao KHÔNG lập phiếu mới:
   *   Nghiệp vụ điều chỉnh = SỬA nội dung phiếu đã có (số lượng, tình trạng,
   *   ngày, diễn giải) và GIỮ NGUYÊN số chứng từ (TH12345). Lập phiếu mới
   *   làm bảng kê lệch với sổ cái và khiến kế toán không xác định được
   *   phiếu nào còn hiệu lực.
   *
   * Endpoint này:
   *  - giữ nguyên `returnNumber` (không có trong body để không thể đổi),
   *  - đảo bút toán tồn kho cũ rồi ghi lại theo dữ liệu mới,
   *  - ghi `audit_logs` action `RECOVERY_RETURN_UPDATE` (before/after) để
   *    `/audit-log` hiện đúng thao tác "Điều chỉnh".
   */
  /**
   * BA 2026-11-30: HỦY phiếu thu hồi tại chỗ — giữ nguyên số chứng từ,
   * đảo bút toán tồn kho trong cùng transaction và ghi audit log
   * `RECOVERY_RETURN_CANCEL` để `/audit-log` hiện đúng lịch sử.
   *
   * Khác `PATCH /returns/:id` (điều chỉnh nội dung): endpoint này chỉ chuyển
   * trạng thái sang CANCELLED, KHÔNG nhận dòng vật tư mới.
   */
  @Patch('returns/:id/cancel')
  @ApiOperation({
    summary: 'Hủy phiếu thu hồi (đảo tồn kho, giữ nguyên số chứng từ)',
  })
  @ApiOkResponse({ type: RecoveryReturnResponseDto })
  cancel(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: CancelRecoveryReturnDto,
  ) {
    return this.service.cancel(actor, id, body?.reason);
  }

  @Patch('returns/:id')
  @ApiOperation({
    summary: 'Điều chỉnh phiếu thu hồi (sửa tại chỗ, giữ nguyên số chứng từ)',
  })
  @ApiOkResponse({ type: RecoveryReturnResponseDto })
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() body: UpdateRecoveryReturnDto,
  ) {
    return this.service.update(actor, id, body);
  }
}
