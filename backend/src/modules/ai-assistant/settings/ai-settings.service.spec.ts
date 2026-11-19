import { AiSettingsService } from './ai-settings.service';

describe('AiSettingsService (ghi audit truoc va sau)', () => {
  function prismaMock() {
    const store: any = {
      row: { id: 'singleton', enabled: false, docsOnlyMode: false, dailyLimitPerUser: 50, dailyTokenBudget: 500000, model: 'gemini-3.5-flash-lite' },
      audits: [] as any[],
    };
    const prisma: any = {
      aiSetting: {
        findUnique: jest.fn(async () => store.row),
        create: jest.fn(async ({ data }: any) => {
          store.row = { ...store.row, ...data };
          return store.row;
        }),
        update: jest.fn(async ({ data }: any) => {
          store.row = { ...store.row, ...data };
          return store.row;
        }),
      },
      aiSettingAudit: {
        create: jest.fn(async ({ data }: any) => {
          store.audits.push(data);
          return data;
        }),
      },
    };
    return { prisma, store };
  }

  it('update ghi audit kem before/after', async () => {
    const { prisma, store } = prismaMock();
    const svc = new AiSettingsService(prisma, { get: () => undefined } as any);
    const after = await svc.update('actor-1', { enabled: true });
    expect(after.enabled).toBe(true);
    expect(store.audits).toHaveLength(1);
    expect(store.audits[0].actorId).toBe('actor-1');
    expect(store.audits[0].before.enabled).toBe(false);
    expect(store.audits[0].after.enabled).toBe(true);
  });

  it('env AI_ENABLED=false thi effective.enabled=false du DB bat', async () => {
    const { prisma } = prismaMock();
    const svc = new AiSettingsService(prisma, { get: (k: string) => (k === 'aiEnabled' ? false : undefined) } as any);
    (prisma.aiSetting.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'singleton', enabled: true, docsOnlyMode: false, dailyLimitPerUser: 50, dailyTokenBudget: 500000, model: 'm',
    });
    const s = await svc.get();
    expect(s.enabled).toBe(false);
  });
});
