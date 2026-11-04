import { AuthService } from './auth.service';
import { hashPassword } from '../../common/password.util';

function makeConfig(values: Record<string, any>) {
  return { get: jest.fn((key: string) => values[key] ?? undefined) };
}

describe('AuthService phase 2 (2.3 temp TTL, 2.4 reuse grace)', () => {
  const baseRole = { code: 'WAREHOUSE_ACCOUNTANT' } as any;

  async function makeAccount(overrides: any = {}) {
    const passwordHash = await hashPassword('MatKhauManh123');
    return {
      id: 'acc-1',
      username: 'ketoankho01',
      passwordHash,
      status: 'ACTIVE',
      mustChangePassword: false,
      tempPasswordExpiresAt: null,
      role: { code: 'WAREHOUSE_ACCOUNTANT', permissions: [] },
      partnerId: null,
      ...overrides,
    };
  }

  it('2.3: mat khau tam het han thi chan login 403 PASSWORD_EXPIRED', async () => {
    const account = await makeAccount({
      mustChangePassword: true,
      tempPasswordExpiresAt: new Date(Date.now() - 1000),
    });
    const prisma: any = {
      account: { findUnique: jest.fn().mockResolvedValue(account), update: jest.fn() },
      session: { create: jest.fn(), updateMany: jest.fn(), update: jest.fn() },
      authEvent: { create: jest.fn().mockResolvedValue({}) },
    };
    const service = new AuthService(prisma, { sign: jest.fn().mockReturnValue('at') } as any, makeConfig({}) as any);
    await expect(service.login('ketoankho01', 'MatKhauManh123')).rejects.toMatchObject({
      status: 403,
    });
    try {
      await service.login('ketoankho01', 'MatKhauManh123');
      throw new Error('Phai nem loi');
    } catch (e: any) {
      expect(e.getResponse()).toMatchObject({ statusCode: 403, code: 'PASSWORD_EXPIRED' });
    }
    expect(prisma.session.create).not.toHaveBeenCalled();
  });

  it('2.4: trong an han thi tu choi nhung khong thu hoi ca ho, khong ghi event', async () => {
    const now = Date.now();
    const session: any = {
      id: 's1',
      accountId: 'acc-1',
      familyId: 'fam-1',
      refreshTokenHash: 'h',
      revokedAt: new Date(now - 2000),
      rotatedAt: new Date(now - 2000),
      expiresAt: new Date(now + 3600 * 1000),
      account: { status: 'ACTIVE', role: baseRole, partnerId: null },
    };
    const prisma: any = {
      session: {
        findUnique: jest.fn().mockResolvedValue(session),
        updateMany: jest.fn(),
        update: jest.fn(),
        create: jest.fn(),
      },
      authEvent: { create: jest.fn().mockResolvedValue({}) },
    };
    const service = new AuthService(
      prisma,
      { sign: jest.fn().mockReturnValue('at') } as any,
      makeConfig({ refreshReuseGraceSeconds: 10 }) as any,
    );
    await expect(service.refresh('raw-token')).rejects.toMatchObject({ status: 401 });
    expect(prisma.session.updateMany).not.toHaveBeenCalled();
    expect(prisma.authEvent.create).not.toHaveBeenCalled();
  });

  it('2.4: qua an han thi thu hoi ca ho va ghi REFRESH_REUSE_DETECTED', async () => {
    const now = Date.now();
    const session: any = {
      id: 's1',
      accountId: 'acc-1',
      familyId: 'fam-1',
      refreshTokenHash: 'h',
      revokedAt: new Date(now - 60 * 1000),
      rotatedAt: new Date(now - 60 * 1000),
      expiresAt: new Date(now + 3600 * 1000),
      account: { status: 'ACTIVE', role: baseRole, partnerId: null },
    };
    const prisma: any = {
      session: {
        findUnique: jest.fn().mockResolvedValue(session),
        updateMany: jest.fn().mockResolvedValue({}),
        update: jest.fn(),
        create: jest.fn(),
      },
      authEvent: { create: jest.fn().mockResolvedValue({}) },
    };
    const service = new AuthService(
      prisma,
      { sign: jest.fn().mockReturnValue('at') } as any,
      makeConfig({ refreshReuseGraceSeconds: 10 }) as any,
    );
    await expect(service.refresh('raw-token')).rejects.toMatchObject({ status: 401 });
    expect(prisma.session.updateMany).toHaveBeenCalledWith({
      where: { familyId: 'fam-1', revokedAt: null },
      data: expect.objectContaining({ revokedAt: expect.any(Date) }),
    });
    expect(prisma.authEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ type: 'REFRESH_REUSE_DETECTED', accountId: 'acc-1' }),
    });
  });
});
