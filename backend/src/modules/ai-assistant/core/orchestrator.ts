import { ForbiddenException, HttpException, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiSettingsService } from '../settings/ai-settings.service';
import { AiUsageService } from '../usage/ai-usage.service';
import { AiKnowledgeService } from '../knowledge/knowledge.service';
import { loadSystemPrompt } from '../knowledge/system-prompt';
import { classifyScope } from '../policy/scope-policy';
import { checkInputLength } from '../policy/input-guard';
import { questionPreview, scrubOutput } from '../policy/output-guard';
import { REFUSAL_MESSAGES, refusalGroupFor } from '../policy/refusal-messages';
import type { LlmClient } from '../llm/llm-client';
import { GeminiClient } from '../llm/gemini-client';
import { MockLlmClient } from '../llm/mock-llm-client';
import { planDataTools } from '../tools/tool-planner';
import { resolveReportPeriod } from '../reports/report-period';
import { AiToolExecutor, type ExecutedTool } from '../tools/data-executor';

export interface ChatSource {
  file: string;
  section: string;
}

export interface ChatTable {
  title: string;
  columns: string[];
  rows: string[][];
}

export interface ChatResult {
  answer: string;
  sources: ChatSource[];
  tables: ChatTable[];
  refused: boolean;
  refusalGroup?: string;
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
}

export interface ReportContext {
  type?: string;
  from?: string;
  to?: string;
  warehouseCode?: string;
  materialCode?: string;
  projectCode?: string;
}

export interface ReportResult {
  summary: string;
  tables: ChatTable[];
  highlights: string[];
  period: { type: string; from: string; to: string };
  refused: boolean;
  refusalGroup?: string;
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
}

export interface ReportInput {
  type?: string;
  from?: string;
  to?: string;
  warehouseCode?: string;
  materialCode?: string;
}

@Injectable()
export class AiOrchestrator {
  private readonly llm: LlmClient;

  constructor(
    private readonly settings: AiSettingsService,
    private readonly usage: AiUsageService,
    private readonly knowledge: AiKnowledgeService,
    private readonly config: ConfigService,
    @Optional() private readonly tools?: AiToolExecutor,
  ) {
    const provider = (this.config.get<string>('aiProvider') ?? process.env.AI_PROVIDER ?? 'mock').trim();
    if (provider === 'gemini') {
      this.llm = new GeminiClient({
        apiKey: this.config.get<string>('geminiApiKey') ?? process.env.GEMINI_API_KEY ?? '',
        model: this.config.get<string>('geminiModel') ?? process.env.GEMINI_MODEL ?? 'gemini-3.6-flash',
        timeoutMs: this.config.get<number>('aiRequestTimeoutMs') ?? 30000,
      });
    } else {
      this.llm = new MockLlmClient();
    }
  }

  async chat(
    user: { id: string; permissions: string[] },
    message: string,
    reportContext?: ReportContext,
  ): Promise<ChatResult> {
    const started = Date.now();
    const maxChars = this.config.get<number>('aiMaxQuestionChars') ?? 2000;
    const maxOutput = this.config.get<number>('aiMaxOutputTokens') ?? 1024;
    const preview = questionPreview(message);

    const effective = await this.settings.get();
    if (!effective.enabled) {
      await this.usage.log({
        userId: user.id,
        status: 'disabled',
        errorCode: 'AI_DISABLED',
        refusalGroup: 'disabled',
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      throw new ForbiddenException({
        statusCode: 403,
        code: 'AI_DISABLED',
        message: 'Mela AI beta dang tat. Vui long lien he quan tri vien de bat.',
      });
    }

    // Gioi han theo nguoi va ngan sach ngay.
    const usedToday = await this.usage.countUserToday(user.id);
    if (usedToday >= effective.dailyLimitPerUser) {
      await this.usage.log({
        userId: user.id,
        status: 'error',
        errorCode: 'AI_RATE_LIMITED',
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      throw new HttpException(
        {
          statusCode: 429,
          code: 'AI_RATE_LIMITED',
          message: 'Ban da dung het luot hoi hom nay. Vui long quay lai vao ngay mai.',
        },
        429,
      );
    }
    const tokensToday = await this.usage.sumTokensToday();
    if (tokensToday >= effective.dailyTokenBudget) {
      await this.usage.log({
        userId: user.id,
        status: 'error',
        errorCode: 'AI_BUDGET_EXCEEDED',
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      throw new HttpException(
        {
          statusCode: 429,
          code: 'AI_BUDGET_EXCEEDED',
          message: 'He thong AI da het ngan sach hom nay. Vui long quay lai vao ngay mai.',
        },
        429,
      );
    }

    // Input guard.
    const inputCheck = checkInputLength(message, maxChars);
    if (!inputCheck.ok) {
      throw new HttpException(
        { statusCode: 400, code: inputCheck.code ?? 'VALIDATION_ERROR', message: inputCheck.message ?? 'Cau hoi khong hop le' },
        400,
      );
    }

    // Scope policy: tu choi ngay, KHONG goi mo hinh, KHONG goi tool.
    const scope = classifyScope(message);
    if (scope.category !== 'allowed') {
      const answer = REFUSAL_MESSAGES[scope.category];
      const group = refusalGroupFor(scope.category);
      await this.usage.log({
        userId: user.id,
        status: 'refused',
        refusalGroup: group,
        toolsUsed: ['search_knowledge'],
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      return { answer, sources: [], tables: [], refused: true, refusalGroup: group };
    }

    // GĐ2: lap ke hoach tool bang quy tac (khong de mo hinh tu quyet).
    // docsOnlyMode = true thi tat tool du lieu.
    const plans = effective.docsOnlyMode ? [] : planDataTools(message, reportContext);

    // Truy xuat tri thuc (khong bat buoc neu da co tool du lieu).
    const hits = this.knowledge.search(message, 3);

    let executed: ExecutedTool[] = [];
    let toolsUsed: string[] = ['search_knowledge'];
    const toolBlocks: string[] = [];
    const tables: ChatTable[] = [];

    if (plans.length && this.tools) {
      const res = await this.tools.execute(plans, user.permissions ?? []);
      executed = res.executed;
      toolsUsed = ['search_knowledge', ...res.toolsUsed];
      if (res.denied) {
        const need = (res.denied.missingPermission ?? []).join(', ');
        const answer =
          `Ban khong co quyen xem du lieu nay${need ? ` (can: ${need})` : ''}. ` +
          `Vui long lien he ke toan hoac quan tri vien de duoc cap quyen.`;
        await this.usage.log({
          userId: user.id,
          status: 'refused',
          refusalGroup: 'forbidden',
          toolsUsed,
          latencyMs: Date.now() - started,
          questionPreview: preview,
        });
        return { answer, sources: [], tables: [], refused: true, refusalGroup: 'forbidden' };
      }
      for (const e of executed) {
        // GĐ2/GĐ3: dua ca khoi loi (NO_DATA / NOT_FOUND) vao LLM de tra loi
        // ro rang "da kiem tra kho that" thay vi fallback chung chung.
        if (e.block) toolBlocks.push(e.block);
        if (e.ok && e.table) tables.push(e.table);
      }
      // Tool duoc lap nhung khong co so lieu + khong co tri thuc + khong co khoi tool
      // -> no_evidence, KHONG goi mo hinh. Neu co khoi tool (ke ca NO_DATA / NOT_FOUND)
      // thi van goi mo hinh de noi ro "da kiem tra kho that".
      const hasOk = executed.some((e) => e.ok);
      if (!hasOk && !hits.length && !toolBlocks.length) {
        const answer = REFUSAL_MESSAGES.no_evidence;
        await this.usage.log({
          userId: user.id,
          status: 'refused',
          refusalGroup: 'no_evidence',
          toolsUsed,
          latencyMs: Date.now() - started,
          questionPreview: preview,
        });
        return { answer, sources: [], tables: [], refused: true, refusalGroup: 'no_evidence' };
      }
      // Co so lieu tool nhung khong co tri thuc van cho phep goi mo hinh de tom tat.
    } else {
      // GĐ1: khong co doan du diem thi KHONG goi mo hinh.
      if (!hits.length) {
        const answer = REFUSAL_MESSAGES.no_evidence;
        await this.usage.log({
          userId: user.id,
          status: 'refused',
          refusalGroup: 'no_evidence',
          toolsUsed: ['search_knowledge'],
          latencyMs: Date.now() - started,
          questionPreview: preview,
        });
        return { answer, sources: [], tables: [], refused: true, refusalGroup: 'no_evidence' };
      }
    }

    const contextBlocks = [
      ...hits.map((h) => `[DU LIEU - NGUON: ${h.file} | Muc: ${h.section}]\n${h.text}`),
      ...toolBlocks,
    ];
    const systemPrompt = loadSystemPrompt();

    try {
      const llmRes = await this.llm.generate({
        systemPrompt,
        contextBlocks,
        question: message.trim(),
        maxOutputTokens: maxOutput,
      });
      if (llmRes.blocked) {
        const answer = REFUSAL_MESSAGES.sensitive_tech;
        await this.usage.log({
          userId: user.id,
          status: 'refused',
          refusalGroup: 'forbidden',
          toolsUsed,
          latencyMs: Date.now() - started,
          questionPreview: preview,
        });
        return { answer, sources: [], tables: [], refused: true, refusalGroup: 'forbidden' };
      }
      const answer = scrubOutput(llmRes.text);
      const sources = hits.map((h) => ({ file: h.file, section: h.section }));
      await this.usage.log({
        userId: user.id,
        status: 'ok',
        toolsUsed,
        inputTokens: llmRes.usage?.inputTokens,
        outputTokens: llmRes.usage?.outputTokens,
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      return { answer, sources, tables, refused: false, usage: llmRes.usage };
    } catch (error: any) {
      const code = error?.code ?? 'AI_UNAVAILABLE';
      const status = error?.status ?? 503;
      await this.usage.log({
        userId: user.id,
        status: 'error',
        errorCode: code,
        toolsUsed,
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      throw new HttpException(
        {
          statusCode: status,
          code,
          message: error?.message ?? 'Mela AI beta tam thoi khong kha dung. Vui long thu lai sau.',
        },
        status,
      );
    }
  }

  async report(
    user: { id: string; permissions: string[] },
    input: ReportInput,
  ): Promise<ReportResult> {
    const started = Date.now();
    const maxOutput = this.config.get<number>('aiMaxOutputTokens') ?? 1024;
    const preview = questionPreview(
      `bao cao ${input.type ?? 'custom'} ${input.from ?? ''}..${input.to ?? ''} ${(input.warehouseCode ?? '').trim()} ${(input.materialCode ?? '').trim()}`.trim(),
    );

    const effective = await this.settings.get();
    if (!effective.enabled) {
      await this.usage.log({
        userId: user.id,
        kind: 'report',
        status: 'disabled',
        errorCode: 'AI_DISABLED',
        refusalGroup: 'disabled',
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      throw new ForbiddenException({
        statusCode: 403,
        code: 'AI_DISABLED',
        message: 'Mela AI beta đang tắt. Vui lòng liên hệ quản trị viên để bật.',
      });
    }

    const usedToday = await this.usage.countUserToday(user.id);
    if (usedToday >= effective.dailyLimitPerUser) {
      await this.usage.log({
        userId: user.id,
        kind: 'report',
        status: 'error',
        errorCode: 'AI_RATE_LIMITED',
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      throw new HttpException(
        {
          statusCode: 429,
          code: 'AI_RATE_LIMITED',
          message: 'Bạn đã dùng hết lượt hỏi hôm nay. Vui lòng quay lại vào ngày mai.',
        },
        429,
      );
    }
    const tokensToday = await this.usage.sumTokensToday();
    if (tokensToday >= effective.dailyTokenBudget) {
      await this.usage.log({
        userId: user.id,
        kind: 'report',
        status: 'error',
        errorCode: 'AI_BUDGET_EXCEEDED',
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      throw new HttpException(
        {
          statusCode: 429,
          code: 'AI_BUDGET_EXCEEDED',
          message: 'Hệ thống AI đã hết ngân sách hôm nay. Vui lòng quay lại vào ngày mai.',
        },
        429,
      );
    }

    let period: { type: string; from: string; to: string };
    try {
      period = resolveReportPeriod({ type: input.type, from: input.from, to: input.to });
    } catch (e: any) {
      throw new HttpException(
        { statusCode: 400, code: 'VALIDATION_ERROR', message: e?.message ?? 'Kỳ báo cáo không hợp lệ' },
        400,
      );
    }

    if (!this.tools) {
      await this.usage.log({
        userId: user.id,
        kind: 'report',
        status: 'error',
        errorCode: 'AI_UNAVAILABLE',
        toolsUsed: ['get_period_summary'],
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      throw new HttpException(
        { statusCode: 503, code: 'AI_UNAVAILABLE', message: 'Mela AI beta tạm thời không khả dụng. Vui lòng thử lại sau.' },
        503,
      );
    }

    const args: Record<string, string | number> = { from: period.from, to: period.to };
    if (input.warehouseCode?.trim()) args.warehouseCode = input.warehouseCode.trim().toUpperCase();
    if (input.materialCode?.trim()) args.materialCode = input.materialCode.trim().toUpperCase();

    const res = await this.tools.execute(
      [{ tool: 'get_period_summary', args, reason: 'GĐ3 bao cao nhap xuat ton' }],
      user.permissions ?? [],
    );
    if (res.denied) {
      const need = (res.denied.missingPermission ?? []).join(', ');
      await this.usage.log({
        userId: user.id,
        kind: 'report',
        status: 'refused',
        refusalGroup: 'forbidden',
        toolsUsed: res.toolsUsed,
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      return {
        summary: `Bạn không có quyền xem dữ liệu báo cáo này${need ? ` (cần: ${need})` : ''}. Vui lòng liên hệ kế toán hoặc quản trị viên để được cấp quyền.`,
        tables: [],
        highlights: [],
        period,
        refused: true,
        refusalGroup: 'forbidden',
      };
    }

    const tables: ChatTable[] = [];
    const toolBlocks: string[] = [];
    for (const e of res.executed) {
      if (e.block) toolBlocks.push(e.block);
      if (e.ok && e.table) tables.push(e.table);
    }
    const ok = res.executed.find((e) => e.ok);
    const groups: Array<{
      materialCode: string;
      materialName: string;
      warehouseCode: string;
      opening: string;
      inbound: string;
      outbound: string;
      closing: string;
    }> = ((ok?.raw as any)?.groups ?? []) as any[];

    if (!ok || !groups.length) {
      const scope = [
        `kỳ ${period.from}..${period.to}`,
        input.warehouseCode?.trim() ? `kho ${input.warehouseCode.trim().toUpperCase()}` : '',
        input.materialCode?.trim() ? `mã ${input.materialCode.trim().toUpperCase()}` : '',
      ]
        .filter(Boolean)
        .join(', ');
      const summary =
        `Đã kiểm tra số liệu kho thật (${scope || 'toàn kho'}) từ bảng inventories / inventory_transactions: ` +
        `chưa có phát sinh nhập xuất tồn phù hợp trong kỳ này. ` +
        `Nếu đã có phiếu nhập/xuất đã duyệt, hãy kiểm tra lại kỳ, kho hoặc mã vật tư.`;
      await this.usage.log({
        userId: user.id,
        kind: 'report',
        status: 'ok',
        toolsUsed: res.toolsUsed,
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      return { summary, tables: [], highlights: [], period, refused: false };
    }

    const num = (s: string): number => {
      const n = Number.parseFloat(s);
      return Number.isFinite(n) ? n : 0;
    };
    const byInbound = [...groups].sort((a, b) => num(b.inbound) - num(a.inbound));
    const byOutbound = [...groups].sort((a, b) => num(b.outbound) - num(a.outbound));
    const negative = groups.filter((g) => num(g.closing) < 0);
    const highlights: string[] = [];
    highlights.push(`Kỳ ${period.from}..${period.to}: ${groups.length} dòng (kho × mã) có phát sinh.`);
    if (byInbound[0] && num(byInbound[0].inbound) > 0) {
      highlights.push(`Nhập nhiều nhất: ${byInbound[0].materialCode} (${byInbound[0].warehouseCode}) nhập ${byInbound[0].inbound}.`);
    }
    if (byOutbound[0] && num(byOutbound[0].outbound) > 0) {
      highlights.push(`Xuất nhiều nhất: ${byOutbound[0].materialCode} (${byOutbound[0].warehouseCode}) xuất ${byOutbound[0].outbound}.`);
    }
    if (negative.length) {
      highlights.push(`Cảnh báo: ${negative.length} dòng tồn cuối âm, ví dụ ${negative[0].materialCode} (${negative[0].warehouseCode}) tồn ${negative[0].closing}.`);
    } else {
      highlights.push('Không có dòng tồn cuối âm trong bảng dữ liệu.');
    }

    const question =
      `Soạn báo cáo nhập xuất tồn kỳ ${period.from}..${period.to}` +
      `${input.warehouseCode?.trim() ? `, kho ${input.warehouseCode.trim().toUpperCase()}` : ''}` +
      `${input.materialCode?.trim() ? `, mã ${input.materialCode.trim().toUpperCase()}` : ''}. ` +
      `Chỉ được diễn giải trên các con số trong khối [TOOL get_period_summary], không bịa thêm số. ` +
      `Nếu bảng rỗng thì nói rõ đã kiểm tra kho thật nhưng chưa có số liệu.`;

    try {
      const llmRes = await this.llm.generate({
        systemPrompt: loadSystemPrompt(),
        contextBlocks: toolBlocks,
        question,
        maxOutputTokens: maxOutput,
      });
      if (llmRes.blocked) {
        await this.usage.log({
          userId: user.id,
          kind: 'report',
          status: 'refused',
          refusalGroup: 'forbidden',
          toolsUsed: res.toolsUsed,
          latencyMs: Date.now() - started,
          questionPreview: preview,
        });
        return { summary: REFUSAL_MESSAGES.sensitive_tech, tables, highlights, period, refused: true, refusalGroup: 'forbidden' };
      }
      const summary = scrubOutput(llmRes.text);
      await this.usage.log({
        userId: user.id,
        kind: 'report',
        status: 'ok',
        toolsUsed: res.toolsUsed,
        inputTokens: llmRes.usage?.inputTokens,
        outputTokens: llmRes.usage?.outputTokens,
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      return { summary, tables, highlights, period, refused: false, usage: llmRes.usage };
    } catch (error: any) {
      const code = error?.code ?? 'AI_UNAVAILABLE';
      const status = error?.status ?? 503;
      await this.usage.log({
        userId: user.id,
        kind: 'report',
        status: 'error',
        errorCode: code,
        toolsUsed: res.toolsUsed,
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      throw new HttpException(
        {
          statusCode: status,
          code,
          message: error?.message ?? 'Mela AI beta tạm thời không khả dụng. Vui lòng thử lại sau.',
        },
        status,
      );
    }
  }
}
