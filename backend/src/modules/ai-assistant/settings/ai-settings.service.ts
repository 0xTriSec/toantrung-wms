import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../common/prisma.service';

export interface AiEffectiveSettings {
  enabled: boolean;
  docsOnlyMode: boolean;
  dailyLimitPerUser: number;
  dailyTokenBudget: number;
  model: string;
  generalQaEnabled: boolean;
  generalQaMaxQuestionChars: number;
  generalQaMaxOutputTokens: number;
  generalQaDailyLimitPerUser: number;
  generalQaDailyTokenBudget: number;
}

@Injectable()
export class AiSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private envEnabled(): boolean {
    return this.config.get<boolean>('aiEnabled') ?? process.env.AI_ENABLED === 'true';
  }

  async get(): Promise<AiEffectiveSettings> {
    const row = await (this.prisma as any).aiSetting.findUnique({ where: { id: 'singleton' } });
    return {
      enabled: this.envEnabled() && !!row?.enabled,
      docsOnlyMode: !!row?.docsOnlyMode,
      dailyLimitPerUser: row?.dailyLimitPerUser ?? this.config.get<number>('aiDailyLimitPerUser') ?? 50,
      dailyTokenBudget: row?.dailyTokenBudget ?? this.config.get<number>('aiDailyTokenBudget') ?? 500000,
      model: row?.model ?? this.config.get<string>('geminiModel') ?? 'gemini-3.5-flash-lite',
      generalQaEnabled: this.config.get<boolean>('generalQaEnabled') ?? process.env.AI_GENERAL_QA_ENABLED === 'true',
      generalQaMaxQuestionChars:
        this.config.get<number>('generalQaMaxQuestionChars') ?? parseInt(process.env.AI_GENERAL_QA_MAX_QUESTION_CHARS ?? '500', 10),
      generalQaMaxOutputTokens:
        this.config.get<number>('generalQaMaxOutputTokens') ?? parseInt(process.env.AI_GENERAL_QA_MAX_OUTPUT_TOKENS ?? '512', 10),
      generalQaDailyLimitPerUser:
        this.config.get<number>('generalQaDailyLimitPerUser') ?? parseInt(process.env.AI_GENERAL_QA_DAILY_LIMIT_PER_USER ?? '20', 10),
      generalQaDailyTokenBudget:
        this.config.get<number>('generalQaDailyTokenBudget') ?? parseInt(process.env.AI_GENERAL_QA_DAILY_TOKEN_BUDGET ?? '200000', 10),
    };
  }

  async getRaw() {
    let row = await (this.prisma as any).aiSetting.findUnique({ where: { id: 'singleton' } });
    if (!row) {
      row = await (this.prisma as any).aiSetting.create({
        data: { id: 'singleton', enabled: false, docsOnlyMode: false },
      });
    }
    return row;
  }

  async update(actorId: string, patch: Partial<AiEffectiveSettings> & { enabled?: boolean; docsOnlyMode?: boolean }) {
    const before = await this.getRaw();
    const data: any = {};
    if (patch.enabled !== undefined) data.enabled = !!patch.enabled;
    if (patch.docsOnlyMode !== undefined) data.docsOnlyMode = !!patch.docsOnlyMode;
    if (patch.dailyLimitPerUser !== undefined) data.dailyLimitPerUser = patch.dailyLimitPerUser;
    if (patch.dailyTokenBudget !== undefined) data.dailyTokenBudget = patch.dailyTokenBudget;
    if (patch.model !== undefined) data.model = patch.model;
    data.updatedBy = actorId;
    const after = await (this.prisma as any).aiSetting.update({ where: { id: 'singleton' }, data });
    // Ghi audit truoc va sau (bang rieng cua module AI).
    await (this.prisma as any).aiSettingAudit.create({
      data: { actorId, before: before as any, after: after as any },
    });
    return after;
  }

  isEnvEnabled(): boolean {
    return this.envEnabled();
  }
}
