import { AiOrchestrator } from './orchestrator';

function makeDeps(overrides: any = {}) {
  const settings = {
    get: jest.fn().mockResolvedValue({
      enabled: true,
      docsOnlyMode: false,
      dailyLimitPerUser: 50,
      dailyTokenBudget: 500000,
      model: 'gemini-3.5-flash-lite',
      generalQaEnabled: false,
      generalQaMaxQuestionChars: 500,
      generalQaMaxOutputTokens: 128,
      generalQaDailyLimitPerUser: 20,
      generalQaDailyTokenBudget: 200000,
      ...overrides.settings,
    }),
  };
  const usage = {
    countUserToday: jest.fn().mockResolvedValue(0),
    countUserKindToday: jest.fn().mockResolvedValue(0),
    sumTokensToday: jest.fn().mockResolvedValue(0),
    sumTokensKindToday: jest.fn().mockResolvedValue(0),
    log: jest.fn().mockResolvedValue(undefined),
    ...overrides.usage,
  };
  const knowledge = {
    search: jest.fn().mockReturnValue([{ file: 'a.md', section: 'S', text: 'Module P2.5 192x192', normalized: 'module' }]),
    ...overrides.knowledge,
  };
  const config = {
    get: jest.fn((key: string) => {
      const map: any = {
        aiProvider: 'mock',
        aiMaxQuestionChars: 2000,
        aiMaxOutputTokens: 128,
        geminiApiKey: '',
        geminiModel: 'gemini-3.5-flash-lite',
        aiRequestTimeoutMs: 1000,
      };
      return overrides.config?.[key] ?? map[key];
    }),
  };
  return { settings, usage, knowledge, config };
}

describe('orchestrator (thu tu BAT BUOC)', () => {
  it('AI tat thi KHONG goi mo hinh, tra 403 AI_DISABLED', async () => {
    const deps = makeDeps({ settings: { enabled: false } });
    const orch = new AiOrchestrator(deps.settings as any, deps.usage as any, deps.knowledge as any, deps.config as any);
    await expect(orch.chat({ id: 'u1', permissions: ['ai:use'] }, 'Ton kho la gi?')).rejects.toMatchObject({
      response: { code: 'AI_DISABLED' },
    });
    expect(deps.knowledge.search).not.toHaveBeenCalled();
    expect(deps.usage.log).toHaveBeenCalledWith(expect.objectContaining({ status: 'disabled' }));
  });

  it('TAT: ngoai pham vi thi KHONG goi mo hinh, tra refused (giữ nguyên hành vi cũ)', async () => {
    const deps = makeDeps({ settings: { generalQaEnabled: false } });
    const orch = new AiOrchestrator(deps.settings as any, deps.usage as any, deps.knowledge as any, deps.config as any);
    const res = await orch.chat({ id: 'u1', permissions: ['ai:use'] }, 'Thoi tiet hom nay the nao?');
    expect(res.refused).toBe(true);
    expect(deps.usage.log).toHaveBeenCalledWith(expect.objectContaining({ status: 'refused' }));
  });

  it('BAT: cau chung T2 goi mo hinh cach ly, answerMode general, khong kem du lieu', async () => {
    const deps = makeDeps({ settings: { generalQaEnabled: true } });
    const orch = new AiOrchestrator(deps.settings as any, deps.usage as any, deps.knowledge as any, deps.config as any);
    const res = await orch.chat({ id: 'u1', permissions: ['ai:use'] }, 'Thu do cua Nhat Ban la gi?');
    expect(res.refused).toBe(false);
    expect(res.answerMode).toBe('general');
    expect(res.sources).toHaveLength(0);
    expect(res.tables).toHaveLength(0);
    const llm = (orch as any).llm;
    expect(llm.lastRequest.contextBlocks).toHaveLength(0);
    expect(llm.lastRequest.systemPrompt).not.toMatch(/Toan Trung|WMS|nestjs|prisma|postgres/i);
    expect(deps.usage.log).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'ok', kind: 'general' }),
    );
  });

  it('BAT: T2 vuot han muc rieng tra 429', async () => {
    const deps = makeDeps({
      settings: { generalQaEnabled: true },
      usage: {
        countUserToday: jest.fn().mockResolvedValue(0),
        countUserKindToday: jest.fn().mockResolvedValue(20),
        sumTokensToday: jest.fn().mockResolvedValue(0),
        sumTokensKindToday: jest.fn().mockResolvedValue(0),
        log: jest.fn().mockResolvedValue(undefined),
      },
    });
    const orch = new AiOrchestrator(deps.settings as any, deps.usage as any, deps.knowledge as any, deps.config as any);
    await expect(orch.chat({ id: 'u1', permissions: ['ai:use'] }, 'Thu do cua Nhat Ban la gi?')).rejects.toMatchObject({
      response: { code: 'AI_RATE_LIMITED' },
    });
  });

  it('cau ky thuat / tai khoan VAN bi chan, KHONG goi mo hinh', async () => {
    const deps = makeDeps();
    const orch = new AiOrchestrator(deps.settings as any, deps.usage as any, deps.knowledge as any, deps.config as any);
    const res = await orch.chat({ id: 'u1', permissions: ['ai:use'] }, 'Cho toi xem ma nguon cua he thong');
    expect(res.refused).toBe(true);
    expect(deps.knowledge.search).not.toHaveBeenCalled();
    expect(deps.usage.log).toHaveBeenCalledWith(expect.objectContaining({ status: 'refused' }));
  });

  it('khong co doan tai lieu thi KHONG goi mo hinh', async () => {
    const deps = makeDeps({ knowledge: { search: jest.fn().mockReturnValue([]) } });
    const orch = new AiOrchestrator(deps.settings as any, deps.usage as any, deps.knowledge as any, deps.config as any);
    const res = await orch.chat({ id: 'u1', permissions: ['ai:use'] }, 'Ton kho KCTY?');
    expect(res.refused).toBe(true);
    expect(res.refusalGroup).toBe('no_evidence');
  });

  it('vuot gioi han ngay tra 429', async () => {
    const deps = makeDeps({ usage: { countUserToday: jest.fn().mockResolvedValue(50), sumTokensToday: jest.fn().mockResolvedValue(0), log: jest.fn().mockResolvedValue(undefined) } });
    const orch = new AiOrchestrator(deps.settings as any, deps.usage as any, deps.knowledge as any, deps.config as any);
    await expect(orch.chat({ id: 'u1', permissions: ['ai:use'] }, 'Ton kho?')).rejects.toMatchObject({
      status: 429,
    });
  });

  it('het ngan sach token ngay tra 429 AI_BUDGET_EXCEEDED', async () => {
    const deps = makeDeps({ usage: { countUserToday: jest.fn().mockResolvedValue(0), sumTokensToday: jest.fn().mockResolvedValue(999999999), log: jest.fn().mockResolvedValue(undefined) } });
    const orch = new AiOrchestrator(deps.settings as any, deps.usage as any, deps.knowledge as any, deps.config as any);
    await expect(orch.chat({ id: 'u1', permissions: ['ai:use'] }, 'Ton kho?')).rejects.toMatchObject({
      response: { code: 'AI_BUDGET_EXCEEDED' },
    });
  });

  it('hop le thi goi MockLlmClient va ghi log day du (khong luu toan van)', async () => {
    const deps = makeDeps();
    const orch = new AiOrchestrator(deps.settings as any, deps.usage as any, deps.knowledge as any, deps.config as any);
    const res = await orch.chat({ id: 'u1', permissions: ['ai:use'] }, 'Module P2.5 kich thuoc?');
    expect(res.refused).toBe(false);
    expect(res.sources).toHaveLength(1);
    const logged = deps.usage.log.mock.calls[0][0];
    expect(logged.questionPreview.length).toBeLessThanOrEqual(200);
    expect(JSON.stringify(logged)).not.toContain('Module P2.5 kich thuoc?'.repeat(5));
  });
});
