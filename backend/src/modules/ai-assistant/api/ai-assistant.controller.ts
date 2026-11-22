import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/require-permissions.decorator';
import { CurrentUser, type AuthUser } from '../../../common/current-user.decorator';
import { AiOrchestrator } from '../core/orchestrator';
import { AiSettingsService } from '../settings/ai-settings.service';
import { AiUsageService } from '../usage/ai-usage.service';
import { AiKnowledgeService } from '../knowledge/knowledge.service';
import { AI_CONFIG_PERMISSION, AI_USAGE_VIEW_PERMISSION, AI_USE_PERMISSION } from '../ai-config-permission';
import { ChatDto, CreateAiReportDto, UpdateSettingsDto, AiLowStockDto, AiReusableDto, AiAuditSearchDto } from './ai.dto';

@ApiTags('ai')
@ApiBearerAuth()
@Controller('ai')
export class AiAssistantController {
  constructor(
    private readonly orchestrator: AiOrchestrator,
    private readonly settings: AiSettingsService,
    private readonly usage: AiUsageService,
    private readonly knowledge: AiKnowledgeService,
  ) {}

  @Get('status')
  @RequirePermissions(AI_USE_PERMISSION)
  @ApiOperation({ summary: 'Trang thai bat/tat AI de giao dien an/hien' })
  async status() {
    const s = await this.settings.get();
    return { enabled: s.enabled, docsOnlyMode: s.docsOnlyMode, generalQaEnabled: s.generalQaEnabled };
  }

  @Post('chat')
  @RequirePermissions(AI_USE_PERMISSION)
  @ApiOperation({ summary: 'Hoi dap tai lieu + so lieu kho (GĐ2); hoi chung T2 khi bat' })
  async chat(@Body() dto: ChatDto, @CurrentUser() user: AuthUser) {
    const result = await this.orchestrator.chat(
      { id: user.id, permissions: user.permissions ?? [] },
      dto.message,
      dto.reportContext,
    );
    return {
      answer: result.answer,
      sources: result.sources,
      tables: result.tables ?? [],
      refused: result.refused,
      refusalGroup: result.refusalGroup ?? null,
      answerMode: result.answerMode ?? 'business',
      usage: result.usage ?? null,
    };
  }

  @Post('reports')
  @RequirePermissions(AI_USE_PERMISSION)
  @ApiOperation({ summary: 'Báo cáo AI ngày/tuần/tháng: số liệu kho thật + nhận xét (GĐ3)' })
  async createReport(@Body() dto: CreateAiReportDto, @CurrentUser() user: AuthUser) {
    const result = await this.orchestrator.report(
      { id: user.id, permissions: user.permissions ?? [] },
      {
        type: dto.type,
        from: dto.from,
        to: dto.to,
        warehouseCode: dto.warehouseCode,
        materialCode: dto.materialCode,
      },
    );
    return {
      summary: result.summary,
      tables: result.tables ?? [],
      highlights: result.highlights ?? [],
      period: result.period,
      refused: result.refused,
      refusalGroup: result.refusalGroup ?? null,
      usage: result.usage ?? null,
    };
  }

  @Post('reports/low-stock')
  @RequirePermissions(AI_USE_PERMISSION)
  @ApiOperation({ summary: 'Gợi ý nhập kho: cảnh báo tồn thấp theo ngưỡng BA A-H (GĐ4)' })
  async lowStock(@Body() dto: AiLowStockDto, @CurrentUser() user: AuthUser) {
    const result = await this.orchestrator.lowStock(
      { id: user.id, permissions: user.permissions ?? [] },
      { from: dto.from, to: dto.to, warehouseCode: dto.warehouseCode, materialCode: dto.materialCode },
    );
    return {
      summary: result.summary,
      tables: result.tables ?? [],
      highlights: result.highlights ?? [],
      period: result.period,
      monthsObserved: result.monthsObserved,
      refused: result.refused,
      refusalGroup: result.refusalGroup ?? null,
    };
  }

  @Post('reports/reusable')
  @RequirePermissions(AI_USE_PERMISSION)
  @ApiOperation({ summary: 'Gợi ý xuất kho: vật tư thu hồi tái sử dụng (GĐ4)' })
  async reusable(@Body() dto: AiReusableDto, @CurrentUser() user: AuthUser) {
    const result = await this.orchestrator.reusable(
      { id: user.id, permissions: user.permissions ?? [] },
      { warehouseCode: dto.warehouseCode, materialCode: dto.materialCode },
    );
    return {
      summary: result.summary,
      tables: result.tables ?? [],
      highlights: result.highlights ?? [],
      refused: result.refused,
      refusalGroup: result.refusalGroup ?? null,
    };
  }

  @Post('audit/search')
  @RequirePermissions(AI_USE_PERMISSION)
  @ApiOperation({ summary: 'Tra cứu nhật ký hoạt động: lệnh nhập/xuất và đợt kiểm kê' })
  async auditSearch(@Body() dto: AiAuditSearchDto, @CurrentUser() user: AuthUser) {
    const result = await this.orchestrator.auditSearch(
      { id: user.id, permissions: user.permissions ?? [] },
      { action: dto.action, entity: dto.entity, entityId: dto.entityId },
    );
    return {
      tables: result.tables ?? [],
      items: result.items ?? [],
      refused: result.refused,
      refusalGroup: result.refusalGroup ?? null,
    };
  }

  @Get('settings')
  @RequirePermissions(AI_CONFIG_PERMISSION)
  @ApiOperation({ summary: 'Doc cai dat AI' })
  async getSettings() {
    return this.settings.getRaw();
  }

  @Patch('settings')
  @RequirePermissions(AI_CONFIG_PERMISSION)
  @ApiOperation({ summary: 'Doi cai dat AI, ghi audit truoc va sau' })
  async updateSettings(@Body() dto: UpdateSettingsDto, @CurrentUser('id') actorId: string) {
    return this.settings.update(actorId, dto);
  }

  @Post('knowledge/reindex')
  @RequirePermissions(AI_CONFIG_PERMISSION)
  @ApiOperation({ summary: 'Nap lai tri thuc tu ai/knowledge' })
  reindex() {
    return this.knowledge.reindex();
  }

  @Get('usage')
  @RequirePermissions(AI_USAGE_VIEW_PERMISSION)
  @ApiOperation({ summary: 'Thong ke luot dung AI' })
  async usageStats() {
    return this.usage.stats(7);
  }
}
