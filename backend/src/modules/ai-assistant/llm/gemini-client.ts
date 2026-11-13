import { Logger } from '@nestjs/common';
import type { LlmClient, LlmRequest, LlmResponse } from './llm-client';

export interface GeminiClientOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
}

/**
 * GeminiClient goi Gemini bang REST qua fetch (Node 22), khong them SDK.
 * POST https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent
 * Khoa dat o header x-goog-api-key, KHONG dat trong URL. Khong log khoa/token/toan van.
 */
export class GeminiClient implements LlmClient {
  private readonly logger = new Logger(GeminiClient.name);

  constructor(private readonly options: GeminiClientOptions) {}

  private endpoint(): string {
    return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.options.model)}:generateContent`;
  }

  private mapError(status: number): { code: 'AI_UNAVAILABLE' | 'AI_RATE_LIMITED'; message: string } {
    if (status === 429) {
      return { code: 'AI_RATE_LIMITED', message: 'Hệ thống AI đang quá tải. Vui lòng thử lại sau.' };
    }
    return { code: 'AI_UNAVAILABLE', message: 'Mela AI beta tạm thời không khả dụng. Vui lòng thử lại sau.' };
  }

  async generate(request: LlmRequest): Promise<LlmResponse> {
    const body = {
      systemInstruction: { parts: [{ text: request.systemPrompt }] },
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: [...request.contextBlocks, `Câu hỏi: ${request.question}`].join('\n\n'),
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: request.maxOutputTokens,
      },
    };

    const maxAttempts = 3;
    let lastStatus = 0;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.options.timeoutMs);
      try {
        // eslint-disable-next-line no-await-in-loop
        const res = await fetch(this.endpoint(), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': this.options.apiKey,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        lastStatus = res.status;
        if (res.status === 429 || res.status === 500 || res.status === 503) {
          if (attempt < maxAttempts) {
            const backoff = 300 * 2 ** (attempt - 1);
            // eslint-disable-next-line no-await-in-loop
            await new Promise((resolve) => setTimeout(resolve, backoff));
            continue;
          }
          const mapped = this.mapError(res.status);
          this.logger.error(`Gemini that bai: status=${res.status} attempt=${attempt}`);
          throw Object.assign(new Error(mapped.message), { status: res.status, code: mapped.code });
        }
        if (!res.ok) {
          const mapped = this.mapError(res.status);
          this.logger.error(`Gemini that bai: status=${res.status} attempt=${attempt}`);
          throw Object.assign(new Error(mapped.message), { status: res.status, code: mapped.code });
        }
        // eslint-disable-next-line no-await-in-loop
        const data = (await res.json()) as any;
        const feedback = data?.promptFeedback;
        if (feedback?.blockReason) {
          return { text: '', blocked: true, blockReason: String(feedback.blockReason) };
        }
        const candidate = data?.candidates?.[0];
        const finishReason = String(candidate?.finishReason ?? '');
        if (finishReason === 'SAFETY' || finishReason === 'BLOCKLIST' || finishReason === 'PROHIBITED_CONTENT') {
          return { text: '', blocked: true, blockReason: finishReason };
        }
        if (!candidate || !Array.isArray(candidate?.content?.parts)) {
          this.logger.error(`Gemini tra dinh dang khong hop le: status=${res.status}`);
          throw Object.assign(new Error('Mela AI beta tạm thời không khả dụng. Vui lòng thử lại sau.'), {
            status: 502,
            code: 'AI_UNAVAILABLE',
          });
        }
        const text = candidate.content.parts
          .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
          .join('')
          .trim();
        const usage = data?.usageMetadata
          ? {
              inputTokens:
                typeof data.usageMetadata.promptTokenCount === 'number'
                  ? data.usageMetadata.promptTokenCount
                  : undefined,
              outputTokens:
                typeof data.usageMetadata.candidatesTokenCount === 'number'
                  ? data.usageMetadata.candidatesTokenCount
                  : undefined,
              totalTokens:
                typeof data.usageMetadata.totalTokenCount === 'number'
                  ? data.usageMetadata.totalTokenCount
                  : undefined,
            }
          : undefined;
        const functionCalls = candidate.content.parts
          .filter((p: any) => p?.functionCall)
          .map((p: any) => ({
            name: String(p.functionCall.name ?? ''),
            args: (p.functionCall.args ?? {}) as Record<string, unknown>,
          }));
        return {
          text,
          usage,
          functionCalls: functionCalls.length ? functionCalls : undefined,
        };
      } catch (error: any) {
        if (error?.code === 'AI_UNAVAILABLE' || error?.code === 'AI_RATE_LIMITED') throw error;
        if (error?.name === 'AbortError') {
          this.logger.error(`Gemini timeout sau ${this.options.timeoutMs}ms`);
          throw Object.assign(new Error('Mela AI beta phản hồi quá lâu. Vui lòng thử lại sau.'), {
            status: 504,
            code: 'AI_UNAVAILABLE',
          });
        }
        this.logger.error(`Gemini lỗi mạng: ${error?.message ?? 'unknown'}`);
        throw Object.assign(new Error('Mela AI beta tạm thời không khả dụng. Vui lòng thử lại sau.'), {
          status: 503,
          code: 'AI_UNAVAILABLE',
        });
      } finally {
        clearTimeout(timer);
      }
    }
    const mapped = this.mapError(lastStatus || 503);
    throw Object.assign(new Error(mapped.message), { status: lastStatus || 503, code: mapped.code });
  }
}
