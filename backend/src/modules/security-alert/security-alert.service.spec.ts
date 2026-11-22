import { SecurityAlertService } from './security-alert.service';

function makeService(opts: {
  failures: { createdAt: Date }[];
  lastSuccess?: Date | null;
  existing?: any;
  created?: any;
  updated?: any;
}) {
  const prisma: any = {
    authEvent: {
      findFirst: jest.fn().mockResolvedValue(
        opts.lastSuccess ? { createdAt: opts.lastSuccess } : null,
      ),
      count: jest.fn().mockImplementation(async ({ where }: any) => {
        const from: Date | undefined = where?.createdAt?.gte;
        return opts.failures.filter((f) => !from || f.createdAt >= from).length;
      }),
    },
    securityAlert: {
      findFirst: jest.fn().mockResolvedValue(opts.existing ?? null),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({
        id: 'new-1',
        status: 'UNREAD',
        ...data,
      })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({
        ...(opts.existing ?? { id: 'ex-1' }),
        ...data,
      })),
      count: jest.fn().mockResolvedValue(1),
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const config: any = { get: (k: string) => (k === 'loginMaxAttempts' ? 5 : k === 'loginWindowMinutes' ? 15 : undefined) };
  const svc = new SecurityAlertService(prisma, config);
  return { svc, prisma };
}

const now = Date.now();
const recentFailures = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ createdAt: new Date(now - (n - i) * 60 * 1000) }));

describe('SecurityAlertService.evaluateAfterFailure', () => {
  it('1-4 lan that bai: khong tao canh bao', async () => {
    const { svc, prisma } = makeService({ failures: recentFailures(4) });
    expect(await svc.evaluateAfterFailure('10.0.0.5', 'ketoankho01')).toBeNull();
    expect(prisma.securityAlert.create).not.toHaveBeenCalled();
  });

  it('lan that bai thu 5 cung IP: tao canh bao ngay, gom username', async () => {
    const { svc, prisma } = makeService({ failures: recentFailures(5) });
    const alert = await svc.evaluateAfterFailure('10.0.0.5', 'KetoanKho01');
    expect(alert).toMatchObject({ ip: '10.0.0.5', failureCount: 5, windowMinutes: 15, status: 'UNREAD' });
    expect(alert.usernames).toEqual(['ketoankho01']);
    expect(prisma.securityAlert.create).toHaveBeenCalledTimes(1);
    // Khong luu mat khau / token
    expect(JSON.stringify(alert).toLowerCase()).not.toContain('password');
    expect(JSON.stringify(alert)).not.toContain('refresh');
  });

  it('tiep tuc that bai (lan 6+): UPDATE canh bao UNREAD, khong INSERT moi', async () => {
    const existing = { id: 'ex-1', ip: '10.0.0.5', status: 'UNREAD', usernames: ['a'] };
    const { svc, prisma } = makeService({ failures: recentFailures(7), existing });
    const alert = await svc.evaluateAfterFailure('10.0.0.5', 'b');
    expect(prisma.securityAlert.create).not.toHaveBeenCalled();
    expect(prisma.securityAlert.update).toHaveBeenCalledWith({
      where: { id: 'ex-1' },
      data: expect.objectContaining({ failureCount: 7 }),
    });
    expect(alert.usernames).toEqual(['a', 'b']);
  });

  it('IP null: bo qua, khong tao canh bao', async () => {
    const { svc, prisma } = makeService({ failures: recentFailures(9) });
    expect(await svc.evaluateAfterFailure(null, 'x')).toBeNull();
    expect(await svc.evaluateAfterFailure('   ', 'x')).toBeNull();
    expect(prisma.securityAlert.create).not.toHaveBeenCalled();
  });

  it('LOGIN_SUCCESS reset dem: that bai cu truoc success khong bi dem', async () => {
    const old = { createdAt: new Date(now - 60 * 60 * 1000) };
    const fresh = recentFailures(2);
    const { svc, prisma } = makeService({
      failures: [old, ...fresh],
      lastSuccess: new Date(now - 30 * 60 * 1000),
    });
    expect(await svc.evaluateAfterFailure('10.0.0.5', 'x')).toBeNull();
    expect(prisma.securityAlert.create).not.toHaveBeenCalled();
  });

  it('IP khac vuot nguong: tao canh bao rieng (khong gop chung IP)', async () => {
    const { svc, prisma } = makeService({ failures: recentFailures(5) });
    const alert = await svc.evaluateAfterFailure('10.0.0.9', 'kinhdoanh01');
    expect(alert).toMatchObject({ ip: '10.0.0.9', failureCount: 5 });
    expect(prisma.securityAlert.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ ip: '10.0.0.9' }) }),
    );
  });

  it('dua dong thoi bi P2002: gom vao canh bao cua request thang, khong spam', async () => {
    const prisma: any = {
      authEvent: {
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(5),
      },
      securityAlert: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ id: 'win-1', ip: '10.0.0.9', status: 'UNREAD', usernames: ['a'] }),
        create: jest.fn().mockRejectedValue({ code: 'P2002' }),
        update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'win-1', ...data })),
      },
    };
    const config: any = { get: (k: string) => (k === 'loginMaxAttempts' ? 5 : 15) };
    const svc = new SecurityAlertService(prisma, config);
    const alert = await svc.evaluateAfterFailure('10.0.0.9', 'b');
    expect(prisma.securityAlert.update).toHaveBeenCalled();
    expect(alert.usernames).toEqual(['a', 'b']);
  });
});
