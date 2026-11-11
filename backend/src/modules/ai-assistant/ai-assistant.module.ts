import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma.module';
import { AiAssistantController } from './api/ai-assistant.controller';
import { AiOrchestrator } from './core/orchestrator';
import { AiSettingsService } from './settings/ai-settings.service';
import { AiUsageService } from './usage/ai-usage.service';
import { AiKnowledgeService } from './knowledge/knowledge.service';
import { AiToolExecutor } from './tools/data-executor';

@Module({
  imports: [PrismaModule],
  controllers: [AiAssistantController],
  providers: [AiOrchestrator, AiSettingsService, AiUsageService, AiKnowledgeService, AiToolExecutor],
  exports: [AiOrchestrator],
})
export class AiAssistantModule {}
