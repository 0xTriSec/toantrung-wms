import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma.service';

@Injectable()
export class AiUsageService {
  constructor(private readonly prisma: PrismaService) {}

  private dayStart(): Date {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return now;
  }

  async countUserToday(userId: string): Promise<number> {
    return (this.prisma as any).aiUsageLog.count({
      where: { userId, createdAt: { gte: this.dayStart() } },
    });
  }

  async countUserKindToday(userId: string, kind: string): Promise<number> {
    return (this.prisma as any).aiUsageLog.count({
      where: { userId, kind, createdAt: { gte: this.dayStart() } },
    });
  }

  async sumTokensToday(): Promise<number> {
    const rows = await (this.prisma as any).aiUsageLog.findMany({
      where: { createdAt: { gte: this.dayStart() } },
      select: { inputTokens: true, outputTokens: true },
    });
    return rows.reduce(
      (s: number, r: any) => s + (r.inputTokens ?? 0) + (r.outputTokens ?? 0),
      0,
    );
  }

  async sumTokensKindToday(kind: string): Promise<number> {
    const rows = await (this.prisma as any).aiUsageLog.findMany({
      where: { kind, createdAt: { gte: this.dayStart() } },
      select: { inputTokens: true, outputTokens: true },
    });
    return rows.reduce(
      (s: number, r: any) => s + (r.inputTokens ?? 0) + (r.outputTokens ?? 0),
      0,
    );
  }

  async log(entry: {
    userId: string;
    kind?: string;
    status: string;
    errorCode?: string;
    refusalGroup?: string;
    toolsUsed?: string[];
    inputTokens?: number;
    outputTokens?: number;
    latencyMs?: number;
    questionPreview?: string;
  }) {
    await (this.prisma as any).aiUsageLog.create({
      data: {
        userId: entry.userId,
        kind: entry.kind ?? 'chat',
        status: entry.status,
        errorCode: entry.errorCode ?? null,
        refusalGroup: entry.refusalGroup ?? null,
        toolsUsed: entry.toolsUsed ?? [],
        inputTokens: entry.inputTokens ?? null,
        outputTokens: entry.outputTokens ?? null,
        latencyMs: entry.latencyMs ?? null,
        questionPreview: (entry.questionPreview ?? '').slice(0, 200) || null,
      },
    });
  }

  async stats(days = 7) {
    const since = new Date(Date.now() - days * 24 * 3600 * 1000);
    const rows = await (this.prisma as any).aiUsageLog.findMany({
      where: { createdAt: { gte: since } },
      select: { status: true, inputTokens: true, outputTokens: true, refusalGroup: true },
    });
    const total = rows.length;
    const tokens = rows.reduce(
      (s: number, r: any) => s + (r.inputTokens ?? 0) + (r.outputTokens ?? 0),
      0,
    );
    const refused = rows.filter((r: any) => r.status === 'refused').length;
    const byRefusal: Record<string, number> = {};
    for (const r of rows as any[]) {
      if (r.refusalGroup) byRefusal[r.refusalGroup] = (byRefusal[r.refusalGroup] ?? 0) + 1;
    }
    return { total, tokens, refused, byRefusal, days };
  }
}
