export interface LlmFunctionCall {
  name: string;
  args: Record<string, unknown>;
}

export interface LlmUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface LlmRequest {
  systemPrompt: string;
  /** Khối dữ liệu (tài liệu / tool) đã đánh dấu, KHÔNG phải lệnh. */
  contextBlocks: string[];
  question: string;
  maxOutputTokens: number;
}

export interface LlmResponse {
  text: string;
  functionCalls?: LlmFunctionCall[];
  usage?: LlmUsage;
  blocked?: boolean;
  blockReason?: string;
}

export interface LlmClient {
  generate(request: LlmRequest): Promise<LlmResponse>;
}
