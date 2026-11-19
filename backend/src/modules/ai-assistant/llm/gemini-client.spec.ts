import { GeminiClient } from './gemini-client';

describe('GeminiClient (fetch gia lap)', () => {
  const opts = { apiKey: 'test-key', model: 'gemini-3.5-flash-lite', timeoutMs: 1000 };
  let capturedUrl = '';
  let capturedHeaders: any = {};

  beforeEach(() => {
    capturedUrl = '';
    capturedHeaders = {};
  });

  function mockFetchOnce(handler: (url: string, init: any) => any) {
    (global as any).fetch = jest.fn(async (url: string, init: any) => {
      capturedUrl = url;
      capturedHeaders = init?.headers ?? {};
      return handler(url, init);
    });
  }

  afterEach(() => {
    jest.restoreAllMocks();
    delete (global as any).fetch;
  });

  it('thanh cong: khoa o header, khong trong URL hay log', async () => {
    mockFetchOnce(() => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'Xin chao' }] }, finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 7, totalTokenCount: 12 },
      }),
    }));
    const client = new GeminiClient(opts);
    const res = await client.generate({ systemPrompt: 'sys', contextBlocks: [], question: 'hi', maxOutputTokens: 10 });
    expect(res.text).toBe('Xin chao');
    expect(res.usage).toMatchObject({ inputTokens: 5, outputTokens: 7 });
    expect(capturedHeaders['x-goog-api-key']).toBe('test-key');
    expect(capturedUrl).not.toContain('test-key');
  });

  it('thu lai 429 roi thanh cong', async () => {
    let n = 0;
    mockFetchOnce(() => {
      n += 1;
      if (n === 1) return { ok: false, status: 429, json: async () => ({}) };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' }],
          usageMetadata: {},
        }),
      };
    });
    const client = new GeminiClient(opts);
    const res = await client.generate({ systemPrompt: 's', contextBlocks: [], question: 'q', maxOutputTokens: 10 });
    expect(res.text).toBe('ok');
    expect(((global as any).fetch as jest.Mock).mock.calls.length).toBe(2);
  });

  it('401 -> AI_UNAVAILABLE, khong thu lai vo han', async () => {
    mockFetchOnce(() => ({ ok: false, status: 401, json: async () => ({}) }));
    const client = new GeminiClient(opts);
    await expect(
      client.generate({ systemPrompt: 's', contextBlocks: [], question: 'q', maxOutputTokens: 10 }),
    ).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
    expect(((global as any).fetch as jest.Mock).mock.calls.length).toBe(1);
  });

  it('bi chan an toan -> blocked', async () => {
    mockFetchOnce(() => ({
      ok: true,
      status: 200,
      json: async () => ({ promptFeedback: { blockReason: 'SAFETY' }, candidates: [] }),
    }));
    const client = new GeminiClient(opts);
    const res = await client.generate({ systemPrompt: 's', contextBlocks: [], question: 'q', maxOutputTokens: 10 });
    expect(res.blocked).toBe(true);
  });

  it('phan hoi sai dinh dang -> loi AI_UNAVAILABLE', async () => {
    mockFetchOnce(() => ({ ok: true, status: 200, json: async () => ({ wrong: true }) }));
    const client = new GeminiClient(opts);
    await expect(
      client.generate({ systemPrompt: 's', contextBlocks: [], question: 'q', maxOutputTokens: 10 }),
    ).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
  });
});
