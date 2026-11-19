import { ForbiddenException, HttpException, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiSettingsService } from '../settings/ai-settings.service';
import { AiUsageService } from '../usage/ai-usage.service';
import { AiKnowledgeService } from '../knowledge/knowledge.service';
import { loadGeneralSystemPrompt, loadSystemPrompt } from '../knowledge/system-prompt';
import { classifyScope } from '../policy/scope-policy';
import { classifyThreeTier } from '../policy/general-qa-policy';
import { hasCompanyIdentifier } from '../policy/company-identifier';
import { checkInputLength } from '../policy/input-guard';
import { questionPreview, scrubOutput } from '../policy/output-guard';
import { REFUSAL_MESSAGES, refusalGroupFor } from '../policy/refusal-messages';
import type { LlmClient } from '../llm/llm-client';
import { GeminiClient } from '../llm/gemini-client';
import { MockLlmClient } from '../llm/mock-llm-client';
import { planDataTools } from '../tools/tool-planner';
import { evaluateMathExpression, formatMathResult, tryExtractMathExpression } from '../tools/calculator';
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
  answerMode?: 'business' | 'general';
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

export interface LowStockInput {
  from?: string;
  to?: string;
  warehouseCode?: string;
  materialCode?: string;
}

export interface LowStockResult {
  summary: string;
  tables: ChatTable[];
  highlights: string[];
  period: { from: string | null; to: string };
  monthsObserved: string;
  refused: boolean;
  refusalGroup?: string;
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
}

export interface ReusableInput {
  warehouseCode?: string;
  materialCode?: string;
}

export interface AuditSearchInput {
  action?: string;
  entity?: string;
  entityId?: string;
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
        model: this.config.get<string>('geminiModel') ?? process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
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

    // Ba tang BAT BUOC (an toan theo huong chan khi nghi ngo):
    // T3 nhay cam (luon tu choi, ke ca hoi chung BAT) -> tu choi ngay.
    // T1 nghiep vu (kho/cong ty, ke ca dinh danh noi bo) -> duong co can cu hien nay.
    // T2 hoi chung (chi khi BAT, khong T3, khong y dinh nghiep vu) -> cach ly ngu canh.
    const three = classifyThreeTier(message, { generalQaEnabled: !!effective.generalQaEnabled });
    if (three.tier === 'sensitive') {
      const scope = classifyScope(message);
      const sensitiveKey =
        scope.category === 'prompt_attack' ||
        scope.category === 'write_request' ||
        scope.category === 'sensitive_account' ||
        scope.category === 'sensitive_tech'
          ? scope.category
          : 'sensitive_tech';
      const answer = REFUSAL_MESSAGES[sensitiveKey];
      const group = refusalGroupFor(sensitiveKey);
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
    // May tinh noi bo cho ke toan: bieu thuc so hoc thuan tuy thi tinh local,
    // khong goi LLM nen ket qua chinh xac tuyet doi, khong ton token.
    const mathExpr = tryExtractMathExpression(message);
    if (mathExpr) {
      const value = evaluateMathExpression(mathExpr);
      if (value !== null) {
        const prettyExpr = mathExpr.replace(/\*/g, '×').replace(/\//g, '÷');
        const answer = `${prettyExpr} = ${formatMathResult(value)}`;
        await this.usage.log({
          userId: user.id,
          kind: 'business',
          status: 'ok',
          toolsUsed: ['calculator'],
          latencyMs: Date.now() - started,
          questionPreview: preview,
        });
        return { answer, sources: [], tables: [], refused: false, answerMode: 'business' };
      }
    }
    if (three.tier === 'out_of_scope_off') {
      // Che do hoi chung TAT: hanh vi y het hien nay (cau ngoai pham vi bi tu choi).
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
    }
    if (three.tier === 'general') {
      // Nhanh T2 hoi chung: han muc rieng, ngu canh cach ly tuyet doi.
      if (message.trim().length > effective.generalQaMaxQuestionChars) {
        throw new HttpException(
          {
            statusCode: 400,
            code: 'VALIDATION_ERROR',
            message: `Câu hỏi chung quá dài (tối đa ${effective.generalQaMaxQuestionChars} ký tự)`,
          },
          400,
        );
      }
      const usedGeneral = await this.usage.countUserKindToday(user.id, 'general');
      if (usedGeneral >= effective.generalQaDailyLimitPerUser) {
        await this.usage.log({
          userId: user.id,
          kind: 'general',
          status: 'error',
          errorCode: 'AI_RATE_LIMITED',
          latencyMs: Date.now() - started,
          questionPreview: preview,
        });
        throw new HttpException(
          {
            statusCode: 429,
            code: 'AI_RATE_LIMITED',
            message: 'Bạn đã dùng hết lượt hỏi chung hôm nay. Vui lòng quay lại vào ngày mai.',
          },
          429,
        );
      }
      const tokensGeneral = await this.usage.sumTokensKindToday('general');
      if (tokensGeneral >= effective.generalQaDailyTokenBudget) {
        await this.usage.log({
          userId: user.id,
          kind: 'general',
          status: 'error',
          errorCode: 'AI_BUDGET_EXCEEDED',
          latencyMs: Date.now() - started,
          questionPreview: preview,
        });
        throw new HttpException(
          {
            statusCode: 429,
            code: 'AI_BUDGET_EXCEEDED',
            message: 'Hệ thống AI đã hết ngân sách hỏi chung hôm nay. Vui lòng quay lại vào ngày mai.',
          },
          429,
        );
      }
      if (hasCompanyIdentifier(message)) {
        const answer =
          'Câu hỏi chứa thông tin nội bộ nên không dùng chế độ hỏi chung. Đừng nhập thông tin nội bộ vào câu hỏi chung.';
        await this.usage.log({
          userId: user.id,
          kind: 'general',
          status: 'refused',
          refusalGroup: 'forbidden',
          toolsUsed: [],
          latencyMs: Date.now() - started,
          questionPreview: preview,
        });
        return { answer, sources: [], tables: [], refused: true, refusalGroup: 'forbidden' };
      }
      try {
        const llmRes = await this.llm.generate({
          systemPrompt: loadGeneralSystemPrompt(),
          contextBlocks: [],
          question: message.trim(),
          maxOutputTokens: effective.generalQaMaxOutputTokens,
        });
        if (llmRes.blocked) {
          const answer = REFUSAL_MESSAGES.sensitive_tech;
          await this.usage.log({
            userId: user.id,
            kind: 'general',
            status: 'refused',
            refusalGroup: 'forbidden',
            toolsUsed: [],
            latencyMs: Date.now() - started,
            questionPreview: preview,
          });
          return { answer, sources: [], tables: [], refused: true, refusalGroup: 'forbidden', answerMode: 'general' };
        }
        let answer = scrubOutput(llmRes.text);
        const leakRe =
          /(toan\s*trung|\bwms\b|nestjs|prisma|postgres|jwt|api[\s_-]*key|\bn_[a-z0-9_.-]+|\br_[a-z0-9_.-]+|\b(px|pn|mh|bh|ch)[-_.\s]*\d|hdcctb|@|\b0\d{9,10}\b)/i;
        if (leakRe.test(answer)) {
          answer = REFUSAL_MESSAGES.sensitive_tech;
          await this.usage.log({
            userId: user.id,
            kind: 'general',
            status: 'refused',
            refusalGroup: 'forbidden',
            toolsUsed: [],
            latencyMs: Date.now() - started,
            questionPreview: preview,
          });
          return { answer, sources: [], tables: [], refused: true, refusalGroup: 'forbidden', answerMode: 'general' };
        }
        const sensitiveTopicRe = /(suc khoe|benh|thuoc|y te|luat|phap ly|phap luat|tai chinh|chung khoan|dau tu|bao hiem|medical|legal|finance)/i;
        if (sensitiveTopicRe.test(message) && !/kiem chung|tham khao|chuyen gia/i.test(answer)) {
          answer +=
            '\n\nLưu ý: Thông tin chỉ mang tính tham khảo chung, vui lòng kiểm chứng với chuyên gia, không thay thế tư vấn chuyên môn.';
        }
        await this.usage.log({
          userId: user.id,
          kind: 'general',
          status: 'ok',
          toolsUsed: [],
          inputTokens: llmRes.usage?.inputTokens,
          outputTokens: llmRes.usage?.outputTokens,
          latencyMs: Date.now() - started,
          questionPreview: preview,
        });
        return { answer, sources: [], tables: [], refused: false, answerMode: 'general', usage: llmRes.usage };
      } catch (error: any) {
        const code = error?.code ?? 'AI_UNAVAILABLE';
        const status = error?.status ?? 503;
        await this.usage.log({
          userId: user.id,
          kind: 'general',
          status: 'error',
          errorCode: code,
          toolsUsed: [],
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
    // Tu day tro di la nhanh T1 nghiep vu (nhu hien nay).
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

  private async ensureUsable(
    user: { id: string; permissions: string[] },
    kind: string,
  ): Promise<{ maxOutput: number; started: number } | null> {
    const started = Date.now();
    const maxOutput = this.config.get<number>('aiMaxOutputTokens') ?? 1024;
    const effective = await this.settings.get();
    if (!effective.enabled) {
      await this.usage.log({
        userId: user.id, kind, status: 'disabled', errorCode: 'AI_DISABLED',
        refusalGroup: 'disabled', latencyMs: Date.now() - started,
        questionPreview: 'ai-report',
      });
      throw new ForbiddenException({
        statusCode: 403, code: 'AI_DISABLED',
        message: 'Mela AI beta đang tắt. Vui lòng liên hệ quản trị viên để bật.',
      });
    }
    return { maxOutput, started };
  }

  async lowStock(
    user: { id: string; permissions: string[] },
    input: LowStockInput,
  ): Promise<LowStockResult> {
    await this.ensureUsable(user, 'report');
    const started = Date.now();
    const maxOutput = this.config.get<number>('aiMaxOutputTokens') ?? 1024;
    if (!this.tools) {
      throw new HttpException(
        { statusCode: 503, code: 'AI_UNAVAILABLE', message: 'Mela AI beta tạm thời không khả dụng.' }, 503,
      );
    }
    const args: Record<string, string | number> = {};
    if (input.from?.trim()) args.from = input.from.trim();
    if (input.to?.trim()) args.to = input.to.trim();
    if (input.warehouseCode?.trim()) args.warehouseCode = input.warehouseCode.trim().toUpperCase();
    if (input.materialCode?.trim()) args.materialCode = input.materialCode.trim().toUpperCase();
    const res = await this.tools.execute(
      [{ tool: 'get_low_stock_alerts', args, reason: 'GĐ4 goi y nhap kho' }],
      user.permissions ?? [],
    );
    if (res.denied) {
      const need = (res.denied.missingPermission ?? []).join(', ');
      await this.usage.log({
        userId: user.id, kind: 'report', status: 'refused', refusalGroup: 'forbidden',
        toolsUsed: res.toolsUsed, latencyMs: Date.now() - started, questionPreview: 'goi-y-nhap',
      });
      return {
        summary: `Bạn không có quyền xem dữ liệu này${need ? ` (cần: ${need})` : ''}.`,
        tables: [], highlights: [], period: { from: null, to: '' }, monthsObserved: '8.77',
        refused: true, refusalGroup: 'forbidden',
      };
    }
    const tables: ChatTable[] = [];
    const toolBlocks: string[] = [];
    for (const e of res.executed) {
      if (e.block) toolBlocks.push(e.block);
      if (e.ok && e.table) tables.push(e.table);
    }
    const ok = res.executed.find((e) => e.ok);
    const raw: any = ok?.raw ?? { items: [], from: null, to: '', monthsObserved: '8.77' };
    const items: any[] = raw.items ?? [];
    if (!ok || !items.length) {
      await this.usage.log({
        userId: user.id, kind: 'report', status: 'ok', toolsUsed: res.toolsUsed,
        latencyMs: Date.now() - started, questionPreview: 'goi-y-nhap',
      });
      return {
        summary: 'Đã kiểm tra số liệu kho thật: kỳ này không có mã nào dưới ngưỡng, kho an toàn.',
        tables, highlights: ['Không có mã dưới ngưỡng trong kỳ này.'],
        period: { from: raw.from ?? null, to: raw.to ?? '' },
        monthsObserved: String(raw.monthsObserved ?? '8.77'), refused: false,
      };
    }
    const below = items.filter((x) => x.status === 'Dưới ngưỡng' || x.status === 'HẾT HÀNG');
    const soon = items.filter((x) => x.status === 'Sắp chạm ngưỡng');
    const highlights = [
      `Đã xét ${items.length} dòng (kho × mã), số tháng quan sát ${raw.monthsObserved}.`,
      below.length
        ? `Cần nhập ngay ${below.length} mã, ví dụ ${below[0].materialCode} (${below[0].warehouseCode}) tồn ${below[0].closing} thiếu ${below[0].shortage}.`
        : 'Không có mã HẾT HÀNG / Dưới ngưỡng.',
      soon.length ? `${soon.length} mã sắp chạm ngưỡng cần theo dõi.` : 'Không có mã sắp chạm ngưỡng.',
    ];
    const question =
      `Gợi ý nhập kho theo ngưỡng BA A-H cho kỳ ${raw.from ?? 'đầu'}..${raw.to}. ` +
      `Chỉ diễn giải trên khối [TOOL get_low_stock_alerts], nêu mã Dưới ngưỡng / HẾT HÀNG cần nhập, ` +
      `mã Sắp chạm ngưỡng cần theo dõi, mã An toàn không cần nhập. Không bịa số.`;
    try {
      const llmRes = await this.llm.generate({
        systemPrompt: loadSystemPrompt(), contextBlocks: toolBlocks, question, maxOutputTokens: maxOutput,
      });
      if (llmRes.blocked) {
        return { summary: REFUSAL_MESSAGES.sensitive_tech, tables, highlights, period: { from: raw.from ?? null, to: raw.to ?? '' }, monthsObserved: String(raw.monthsObserved ?? '8.77'), refused: true, refusalGroup: 'forbidden' };
      }
      const summary = scrubOutput(llmRes.text);
      await this.usage.log({
        userId: user.id, kind: 'report', status: 'ok', toolsUsed: res.toolsUsed,
        inputTokens: llmRes.usage?.inputTokens, outputTokens: llmRes.usage?.outputTokens,
        latencyMs: Date.now() - started, questionPreview: 'goi-y-nhap',
      });
      return { summary, tables, highlights, period: { from: raw.from ?? null, to: raw.to ?? '' }, monthsObserved: String(raw.monthsObserved ?? '8.77'), refused: false, usage: llmRes.usage };
    } catch (error: any) {
      const code = error?.code ?? 'AI_UNAVAILABLE';
      const status = error?.status ?? 503;
      throw new HttpException({ statusCode: status, code, message: error?.message ?? 'Mela AI beta tạm thời không khả dụng.' }, status);
    }
  }

  async reusable(
    user: { id: string; permissions: string[] },
    input: ReusableInput,
  ): Promise<{ summary: string; tables: ChatTable[]; highlights: string[]; refused: boolean; refusalGroup?: string }> {
    const started = Date.now();
    const maxOutput = this.config.get<number>('aiMaxOutputTokens') ?? 1024;
    await this.ensureUsable(user, 'report');
    if (!this.tools) {
      throw new HttpException({ statusCode: 503, code: 'AI_UNAVAILABLE', message: 'Mela AI beta tạm thời không khả dụng.' }, 503);
    }
    const args: Record<string, string | number> = { limit: 50 };
    if (input.warehouseCode?.trim()) args.warehouseCode = input.warehouseCode.trim().toUpperCase();
    if (input.materialCode?.trim()) args.materialCode = input.materialCode.trim().toUpperCase();
    const res = await this.tools.execute(
      [{ tool: 'list_reusable_recovered', args, reason: 'GĐ4 goi y xuat thu hoi' }],
      user.permissions ?? [],
    );
    if (res.denied) {
      return { summary: 'Bạn không có quyền xem dữ liệu thu hồi.', tables: [], highlights: [], refused: true, refusalGroup: 'forbidden' };
    }
    const tables: ChatTable[] = [];
    const toolBlocks: string[] = [];
    for (const e of res.executed) {
      if (e.block) toolBlocks.push(e.block);
      if (e.ok && e.table) tables.push(e.table);
    }
    const ok = res.executed.find((e) => e.ok);
    const items: any[] = ((ok?.raw as any)?.items ?? []) as any[];
    if (!ok || !items.length) {
      await this.usage.log({ userId: user.id, kind: 'report', status: 'ok', toolsUsed: res.toolsUsed, latencyMs: Date.now() - started, questionPreview: 'goi-y-xuat' });
      return { summary: 'Đã kiểm tra kho thu hồi thật: hiện chưa có vật tư đủ điều kiện tái sử dụng.', tables, highlights: ['Kho thu hồi trống hoặc chưa đạt QC.'], refused: false };
    }
    const highlights = [
      `Có ${items.length} dòng thu hồi đủ điều kiện tái sử dụng.`,
      `Ví dụ ${items[0].materialCode} (${items[0].warehouseCode}) còn ${items[0].quantity}.`,
      'AI không tự tạo phiếu xuất — người lập phiếu chọn mã rồi mang sang phiếu xuất nháp.',
    ];
    const question =
      `Gợi ý xuất kho tái sử dụng từ khối [TOOL list_reusable_recovered]. ` +
      `Liệt kê mã đủ điều kiện, nhắc mang sang phiếu xuất nháp, không tự tạo phiếu. Không bịa số.`;
    const llmRes = await this.llm.generate({ systemPrompt: loadSystemPrompt(), contextBlocks: toolBlocks, question, maxOutputTokens: maxOutput });
    const summary = scrubOutput(llmRes.text);
    await this.usage.log({
      userId: user.id, kind: 'report', status: 'ok', toolsUsed: res.toolsUsed,
      inputTokens: llmRes.usage?.inputTokens, outputTokens: llmRes.usage?.outputTokens,
      latencyMs: Date.now() - started, questionPreview: 'goi-y-xuat',
    });
    return { summary, tables, highlights, refused: false };
  }

  async auditSearch(
    user: { id: string; permissions: string[] },
    input: AuditSearchInput,
  ): Promise<{ tables: ChatTable[]; items: Array<{ id: string; actorId: string | null; action: string; entity: string | null; entityId: string | null; createdAt: string }>; refused: boolean; refusalGroup?: string }> {
    const started = Date.now();
    await this.ensureUsable(user, 'report');
    if (!this.tools) {
      throw new HttpException({ statusCode: 503, code: 'AI_UNAVAILABLE', message: 'Mela AI beta tạm thời không khả dụng.' }, 503);
    }
    const args: Record<string, string | number> = { limit: 20 };
    if (input.action?.trim()) args.action = input.action.trim();
    if (input.entity?.trim()) args.entity = input.entity.trim();
    if (input.entityId?.trim()) args.entityId = input.entityId.trim().toUpperCase();
    const res = await this.tools.execute([{ tool: 'search_audit', args, reason: 'GĐ4 tra cuu nhat ky' }], user.permissions ?? []);
    if (res.denied) {
      return { tables: [], items: [], refused: true, refusalGroup: 'forbidden' };
    }
    const tables: ChatTable[] = [];
    for (const e of res.executed) if (e.ok && e.table) tables.push(e.table);
    const ok = res.executed.find((e) => e.ok);
    await this.usage.log({ userId: user.id, kind: 'report', status: ok ? 'ok' : 'refused', refusalGroup: ok ? undefined : 'no_evidence', toolsUsed: res.toolsUsed, latencyMs: Date.now() - started, questionPreview: 'audit' });
    return { tables, items: (((ok?.raw as any)?.items ?? []) as any[]), refused: !ok, refusalGroup: ok ? undefined : 'no_evidence' };
  }
}
