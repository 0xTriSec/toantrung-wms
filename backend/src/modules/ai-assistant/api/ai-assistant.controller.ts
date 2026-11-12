import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../../common/require-permissions.decorator';
import { CurrentUser, type AuthUser } from '../../../common/current-user.decorator';
import { AiOrchestrator } from '../core/orchestrator';
import { AiSettingsService } from '../settings/ai-settings.service';
import { AiUsageService } from '../usage/ai-usage.service';
import { AiKnowledgeService } from '../knowledge/knowledge.service';
import { AI_CONFIG_PERMISSION, AI_USAGE_VIEW_PERMISSION, AI_USE_PERMISSION } from '../ai-config-permission';
import { ChatDto, CreateAiReportDto, UpdateSettingsDto } from './ai.dto';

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
    return { enabled: s.enabled, docsOnlyMode: s.docsOnlyMode };
  }

  @Post('chat')
  @RequirePermissions(AI_USE_PERMISSION)
  @ApiOperation({ summary: 'Hoi dap tai lieu + so lieu kho (GĐ2)' })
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
