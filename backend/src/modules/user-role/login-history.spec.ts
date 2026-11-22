import { UserRoleService, parseUserAgent } from './user-role.service';

function makeService(authEvents: any[]) {
  const prisma: any = {
    account: { findUnique: jest.fn(), count: jest.fn(), update: jest.fn() },
    role: { findUnique: jest.fn() },
    session: { updateMany: jest.fn() },
    authEvent: {
      create: jest.fn().mockResolvedValue({}),
      count: jest.fn().mockImplementation(async ({ where }: any) => {
        return authEvents.filter((e) => {
          if (where?.type && typeof where.type === 'string' && e.type !== where.type) return false;
          if (where?.type?.in && !where.type.in.includes(e.type)) return false;
          return true;
        }).length;
      }),
      findMany: jest.fn().mockImplementation(async ({ where }: any) => {
        let rows = authEvents;
        if (where?.type && typeof where.type === 'string') rows = rows.filter((e) => e.type === where.type);
        if (where?.type?.in) rows = rows.filter((e) => where.type.in.includes(e.type));
        return rows;
      }),
    },
  };
  const svc = new UserRoleService(prisma, undefined);
  return { svc, prisma };
}

describe('parseUserAgent (khong them dependency)', () => {
  it('nhan Chrome tren Windows 10', () => {
    const ua =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
    expect(parseUserAgent(ua)).toEqual({ browser: 'Chrome', browserVersion: '126', os: 'Windows 10/11' });
  });

  it('uu tien Edge truoc Chrome, nhan Android', () => {
    const ua =
      'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 EdgA/124.0.0.0';
    expect(parseUserAgent(ua)).toEqual({ browser: 'Edge', browserVersion: '124', os: 'Android 13' });
  });

  it('nhan Safari macOS va Firefox', () => {
    expect(
      parseUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
      ),
    ).toEqual({ browser: 'Safari', browserVersion: '17', os: 'macOS 10.15.7' });
    expect(
      parseUserAgent('Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0'),
    ).toEqual({ browser: 'Firefox', browserVersion: '127', os: 'Linux' });
  });

  it('UA trong tra ve null thay vi do', () => {
    expect(parseUserAgent(null)).toEqual({ browser: null, browserVersion: null, os: null });
    expect(parseUserAgent('')).toEqual({ browser: null, browserVersion: null, os: null });
  });
});

describe('UserRoleService.listLoginHistory', () => {
  const rows = [
    {
      id: 'e1',
      type: 'LOGIN_SUCCESS',
      usernameAttempted: 'ketoankho01',
      ip: '10.0.0.5',
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      detail: null,
      createdAt: new Date('2026-11-21T08:00:00Z'),
      account: { username: 'ketoankho01', fullName: 'Ke toan kho 01' },
    },
    {
      id: 'e2',
      type: 'LOGIN_FAILED',
      usernameAttempted: 'ketoankho01',
      ip: '10.0.0.5',
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0',
      detail: { reason: 'INVALID_CREDENTIALS' },
      createdAt: new Date('2026-11-21T08:05:00Z'),
      account: { username: 'ketoankho01', fullName: 'Ke toan kho 01' },
    },
  ];

  it('map dung trang thai / browser / OS, khong lo mat khau hay token', async () => {
    const { svc } = makeService(rows);
    const res = await svc.listLoginHistory({ page: 1, pageSize: 20 });
    expect(res.total).toBe(2);
    const success = res.items.find((i: any) => i.id === 'e1');
    const failed = res.items.find((i: any) => i.id === 'e2');
    expect(success).toMatchObject({
      username: 'ketoankho01',
      ip: '10.0.0.5',
      ipKind: 'PRIVATE_LAN',
      browser: 'Chrome',
      browserVersion: '126',
      os: 'Windows 10/11',
      status: 'SUCCESS',
      failReason: null,
    });
    expect(failed).toMatchObject({
      browser: 'Firefox',
      browserVersion: '127',
      os: 'Linux',
      status: 'FAILED',
      failReason: 'INVALID_CREDENTIALS',
    });
    // Tuyet doi khong tra mat khau / token
    for (const item of res.items) {
      expect(JSON.stringify(item).toLowerCase()).not.toContain('password');
      expect(JSON.stringify(item)).not.toContain('refresh');
      expect(JSON.stringify(item)).not.toContain('accessToken');
    }
  });

  it('loc status FAILED chi tra LOGIN_FAILED', async () => {
    const { svc, prisma } = makeService(rows);
    const res = await svc.listLoginHistory({ status: 'FAILED' });
    expect(res.total).toBe(1);
    expect(prisma.authEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ type: 'LOGIN_FAILED' }) }),
    );
  });

  it('status la thi 400 VALIDATION_ERROR', async () => {
    const { svc } = makeService(rows);
    await expect(svc.listLoginHistory({ status: 'SUCCESSFUL' } as any)).rejects.toMatchObject({ status: 400 });
  });

  it('khoang thoi gian sai thi 400', async () => {
    const { svc } = makeService(rows);
    await expect(svc.listLoginHistory({ from: 'khong-phai-ngay' })).rejects.toMatchObject({ status: 400 });
  });
});
