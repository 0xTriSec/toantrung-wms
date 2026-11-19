import type { LlmClient, LlmRequest, LlmResponse } from './llm-client';

/**
 * MockLlmClient xac dinh, dung cho test va khi AI_PROVIDER=mock.
 * Khong goi mang, khong doc khoa.
 */
export class MockLlmClient implements LlmClient {
  public lastRequest: LlmRequest | null = null;

  async generate(request: LlmRequest): Promise<LlmResponse> {
    this.lastRequest = request;
    const question = request.question.trim().slice(0, 120);
    return {
      text: `[mock] Đã nhận câu hỏi: ${question}. Dữ liệu tham khảo: ${request.contextBlocks.length} khối.`,
      usage: { inputTokens: 10, outputTokens: 20, totalTokens: 30 },
    };
  }
}
