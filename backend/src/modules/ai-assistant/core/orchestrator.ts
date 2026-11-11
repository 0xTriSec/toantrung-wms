import { ForbiddenException, HttpException, Injectable } from '@nestjs/common';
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

export interface ChatSource {
  file: string;
  section: string;
}

export interface ChatResult {
  answer: string;
  sources: ChatSource[];
  refused: boolean;
  refusalGroup?: string;
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
}

@Injectable()
export class AiOrchestrator {
  private readonly llm: LlmClient;

  constructor(
    private readonly settings: AiSettingsService,
    private readonly usage: AiUsageService,
    private readonly knowledge: AiKnowledgeService,
    private readonly config: ConfigService,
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

  async chat(user: { id: string; permissions: string[] }, message: string): Promise<ChatResult> {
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
        message: 'Tro ly AI dang tat. Vui long lien he quan tri vien de bat.',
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

    // Scope policy: tu choi ngay, KHONG goi mo hinh.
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
      return { answer, sources: [], refused: true, refusalGroup: group };
    }

    // Truy xuat tri thuc; khong co doan du diem thi KHONG goi mo hinh.
    const hits = this.knowledge.search(message, 3);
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
      return { answer, sources: [], refused: true, refusalGroup: 'no_evidence' };
    }

    const contextBlocks = hits.map(
      (h) => `[DU LIEU - NGUON: ${h.file} | Muc: ${h.section}]\n${h.text}`,
    );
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
          toolsUsed: ['search_knowledge'],
          latencyMs: Date.now() - started,
          questionPreview: preview,
        });
        return { answer, sources: [], refused: true, refusalGroup: 'forbidden' };
      }
      const answer = scrubOutput(llmRes.text);
      const sources = hits.map((h) => ({ file: h.file, section: h.section }));
      await this.usage.log({
        userId: user.id,
        status: 'ok',
        toolsUsed: ['search_knowledge'],
        inputTokens: llmRes.usage?.inputTokens,
        outputTokens: llmRes.usage?.outputTokens,
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      return { answer, sources, refused: false, usage: llmRes.usage };
    } catch (error: any) {
      const code = error?.code ?? 'AI_UNAVAILABLE';
      const status = error?.status ?? 503;
      await this.usage.log({
        userId: user.id,
        status: 'error',
        errorCode: code,
        toolsUsed: ['search_knowledge'],
        latencyMs: Date.now() - started,
        questionPreview: preview,
      });
      throw new HttpException(
        {
          statusCode: status,
          code,
          message: error?.message ?? 'Tro ly AI tam thoi khong kha dung. Vui long thu lai sau.',
        },
        status,
      );
    }
  }
}
